import { start } from "@convex-dev/workflow";
import { v } from "convex/values";
import {
  type Billing,
  CI_PRICE_TENTHS,
  canReserveCredits,
  FRESH_DAYS,
  MAX_BATCH,
  RESERVE_TENTHS,
  settledTenths,
} from "../domain/people/credits";
import {
  type ExistingPerson,
  originAllowedForTarget,
  resolveIdentity,
  suppressionKeys,
} from "../domain/people/identity";
import { normalizeEmployer, normalizeName, profileKey } from "../domain/people/normalize";
import { classifyRole } from "../domain/people/roles";
import { sanitizeProviderLead, sanitizeUrl, stripContactPatterns } from "../domain/people/sanitize";
import { classifySource } from "../domain/people/sources";
import { LIMITS, type Origin, type RunStatus } from "../domain/people/types";
import { checkWebsite } from "../domain/roster/website";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import {
  eligibilityOf,
  personSuppressionKeys,
  recordSuppressions,
  suppressedAny,
} from "./lib/peopleRead";
import { claimTypeV, verificationV } from "./lib/peopleValidators";

type Ctx = QueryCtx | MutationCtx;
const DAY = 24 * 3600 * 1000;
const REVIEW_ROLES = ["admin", "reviewer"] as const;
const NOT_STATED = "Not stated";

const billingV = v.union(
  v.object({ kind: v.literal("none") }),
  v.object({ kind: v.literal("known"), tenths: v.number() }),
  v.object({ kind: v.literal("unknown") }),
);

// ---------------------------------------------------------------- helpers

async function budgetOf(ctx: Ctx, workspaceId: Id<"workspaces">) {
  return ctx.db
    .query("providerBudgets")
    .withIndex("by_workspace_provider", (q) =>
      q.eq("workspaceId", workspaceId).eq("provider", "sixtyfour"),
    )
    .unique();
}

/** The ACO's own public reporting website from the active roster snapshot, or null. */
async function reportingUrlOf(ctx: Ctx, org: Doc<"organizations">): Promise<string | null> {
  const state = await ctx.db
    .query("datasetState")
    .withIndex("by_workspace_dataset", (q) =>
      q.eq("workspaceId", org.workspaceId).eq("datasetKey", "mssp_roster"),
    )
    .unique();
  if (!state?.activeSnapshotId) return null;
  const snapshotId = state.activeSnapshotId;
  const record = await ctx.db
    .query("sourceRecords")
    .withIndex("by_snapshot_key", (q) =>
      q.eq("snapshotId", snapshotId).eq("rowKey", org.externalId),
    )
    .unique();
  const cell = record?.cells.find((c) => c.column === "aco_public_reporting_website")?.cell;
  if (cell?.state !== "present" || typeof cell.value !== "string") return null;
  const check = checkWebsite(cell.value);
  return check.ok ? check.link : null;
}

type Settle = {
  status: Doc<"leadershipRuns">["status"];
  billing: Billing;
  errorCode?: string;
  providerJobId?: string;
  counts?: { leads: number; accepted: number; rejected: number };
};

/**
 * Ends a run exactly once and reconciles the credit reservation against what was actually charged:
 * the reported charge when known, nothing for pre-work refusals, and the full reservation when billing
 * is ambiguous (never assume an unconfirmed call was free).
 */
async function settle(ctx: MutationCtx, run: Doc<"leadershipRuns">, s: Settle): Promise<boolean> {
  if (run.status !== "queued" && run.status !== "running") return false;
  const charged = run.reservedTenths > 0 ? settledTenths(s.billing, run.reservedTenths) : 0;
  if (run.reservedTenths > 0) {
    const budget = await budgetOf(ctx, run.workspaceId);
    if (budget) {
      await ctx.db.patch(budget._id, {
        reservedTenths: Math.max(0, budget.reservedTenths - run.reservedTenths),
        spentTenths: budget.spentTenths + charged,
        updatedAt: Date.now(),
      });
    }
  }
  await ctx.db.patch(run._id, {
    status: s.status,
    creditTenths: charged,
    ...(s.errorCode ? { errorCode: s.errorCode } : {}),
    ...(s.providerJobId ? { providerJobId: s.providerJobId } : {}),
    ...(s.counts ? { counts: s.counts } : {}),
    completedAt: Date.now(),
  });
  await audit(
    ctx,
    run.workspaceId,
    run.startedBy,
    `leadership.${s.status}`,
    String(run.organizationId),
    s.errorCode ?? String(run._id),
  );
  return true;
}

type RunBrief = {
  runId: Id<"leadershipRuns">;
  organizationId: Id<"organizations">;
  status: RunStatus;
  errorCode: string | null;
};
const briefOf = (r: Doc<"leadershipRuns">): RunBrief => ({
  runId: r._id,
  organizationId: r.organizationId,
  status: r.status,
  errorCode: r.errorCode ?? null,
});

// ---------------------------------------------------------------- start

/**
 * Starts discovery for one organization or a bounded batch. Admin or analyst only. Everything that can
 * spend credits is decided here in one transaction: idempotent replay, one active batch per workspace
 * (with waves of two this bounds provider concurrency at two), fresh-result reuse, and the reservation.
 */
export const startDiscovery = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationIds: v.array(v.id("organizations")),
    requestKey: v.string(),
    refresh: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    const batchKey = args.requestKey.trim();
    if (batchKey.length < 8 || batchKey.length > 64) {
      fail("INVALID_INPUT", "Request key must be 8-64 characters.");
    }
    const ids = [...new Set(args.organizationIds)];
    if (ids.length === 0 || ids.length > MAX_BATCH) {
      fail("INVALID_INPUT", `Choose 1-${MAX_BATCH} organizations.`);
    }
    const prior = await ctx.db
      .query("leadershipRuns")
      .withIndex("by_batch", (q) => q.eq("workspaceId", args.workspaceId).eq("batchKey", batchKey))
      .collect();
    if (prior.length > 0) {
      return { ok: true as const, replayed: true, batchKey, runs: prior.map(briefOf) };
    }
    const recent = await ctx.db
      .query("leadershipRuns")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(60);
    if (recent.some((r) => r.status === "queued" || r.status === "running")) {
      return {
        ok: false as const,
        code: "discovery_in_progress",
        reason: "Another discovery batch is running. Discovery runs two organizations at a time.",
      };
    }
    const orgs: Doc<"organizations">[] = [];
    for (const id of ids) {
      const org = assertOwned(await ctx.db.get(id), args.workspaceId);
      if (org.rosterStatus !== "active") {
        fail("INVALID_INPUT", `${org.externalId} is not active on the current roster.`);
      }
      orgs.push(org);
    }
    const now = Date.now();
    const budget = await budgetOf(ctx, args.workspaceId);
    let reserved = budget?.reservedTenths ?? 0;
    const queued: Id<"leadershipRuns">[] = [];
    const runs: RunBrief[] = [];
    for (const org of orgs) {
      const synthetic = originAllowedForTarget("synthetic", org.externalId);
      const base = {
        workspaceId: args.workspaceId,
        organizationId: org._id,
        batchKey,
        requestKey: `${batchKey}:${org._id}`,
        provider: synthetic ? ("fixture" as const) : ("sixtyfour_company_intelligence" as const),
        creditTenths: 0,
        startedBy: identity.tokenIdentifier,
        startedAt: now,
      };
      const skip = async (status: "skipped_fresh" | "skipped_budget", errorCode?: string) => {
        const runId = await ctx.db.insert("leadershipRuns", {
          ...base,
          status,
          reservedTenths: 0,
          ...(errorCode ? { errorCode } : {}),
          completedAt: now,
        });
        runs.push({ runId, organizationId: org._id, status, errorCode: errorCode ?? null });
      };
      if (!args.refresh) {
        const own = await ctx.db
          .query("leadershipRuns")
          .withIndex("by_org_time", (q) => q.eq("organizationId", org._id))
          .order("desc")
          .take(10);
        const done = own.find((r) => r.status === "completed");
        if (done && now - (done.completedAt ?? done.startedAt) <= FRESH_DAYS * DAY) {
          await skip("skipped_fresh");
          continue;
        }
      }
      let reservedNow = 0;
      if (!synthetic) {
        const decision = canReserveCredits(
          budget
            ? {
                limitTenths: budget.limitTenths,
                spentTenths: budget.spentTenths,
                reservedTenths: reserved,
              }
            : null,
          RESERVE_TENTHS,
        );
        if (!decision.ok) {
          await skip("skipped_budget", decision.reason);
          continue;
        }
        reserved += RESERVE_TENTHS;
        reservedNow = RESERVE_TENTHS;
      }
      const runId = await ctx.db.insert("leadershipRuns", {
        ...base,
        status: "queued",
        reservedTenths: reservedNow,
      });
      queued.push(runId);
      runs.push({ runId, organizationId: org._id, status: "queued", errorCode: null });
    }
    if (budget && reserved !== budget.reservedTenths) {
      await ctx.db.patch(budget._id, { reservedTenths: reserved, updatedAt: now });
    }
    if (queued.length > 0) {
      const workflowId = await start(
        ctx,
        internal.leadershipWorkflow.discoverBatch,
        { runIds: queued },
        { onComplete: internal.leadership.onBatchComplete, context: { runIds: queued } },
      );
      for (const id of queued) await ctx.db.patch(id, { workflowId: String(workflowId) });
    }
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "leadership.started",
      batchKey,
      `${queued.length}/${orgs.length} queued`,
    );
    return { ok: true as const, replayed: false, batchKey, runs };
  },
});

// ---------------------------------------------------------------- run lifecycle (internal)

/** queued -> running, atomically; returns what the action needs (no secrets), or null if it must not run. */
export const markRunning = internalMutation({
  args: { runId: v.id("leadershipRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (run?.status !== "queued") return null;
    const org = await ctx.db.get(run.organizationId);
    if (!org || org.workspaceId !== run.workspaceId) return null;
    await ctx.db.patch(run._id, { status: "running" });
    return {
      runId: run._id,
      provider: run.provider,
      requestKey: run.requestKey,
      externalId: org.externalId,
      name: org.name,
      reportingUrl: await reportingUrlOf(ctx, org),
    };
  },
});

const leadV = v.object({
  name: v.string(),
  title: v.string(),
  organization: v.optional(v.string()),
  profileUrl: v.optional(v.string()),
  sourceUrls: v.array(v.string()),
});
const claimV = v.object({
  leadIndex: v.number(),
  claimType: claimTypeV,
  url: v.string(),
  excerpt: v.string(),
  verification: verificationV,
  checkedAt: v.number(),
});

/**
 * Persists a successful provider result. Every rule is enforced here, not in the action: provider text is
 * re-sanitized, suppression is checked before any insert, synthetic isolation is enforced, identity is
 * resolved conservatively, source kind is recomputed (the caller's claim is ignored), a provider-only
 * source can never be `verified`, and eligibility is never stored (it is derived at read time).
 */
export const recordResult = internalMutation({
  args: {
    runId: v.id("leadershipRuns"),
    jobId: v.string(),
    creditTenths: v.number(),
    leads: v.array(leadV),
    claims: v.array(claimV),
    rejectedLeads: v.number(),
  },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (run?.status !== "running") return { settled: false };
    const org = assertOwned(await ctx.db.get(run.organizationId), run.workspaceId);
    const origin: Origin = run.provider === "fixture" ? "synthetic" : "provider";
    const known = { kind: "known" as const, tenths: args.creditTenths };
    if (!originAllowedForTarget(origin, org.externalId)) {
      await settle(ctx, run, {
        status: "failed",
        billing: known,
        errorCode: "isolation_violation",
        providerJobId: args.jobId,
      });
      return { settled: true };
    }
    if (args.creditTenths > CI_PRICE_TENTHS && run.provider !== "fixture") {
      await settle(ctx, run, {
        status: "failed",
        billing: known,
        errorCode: "unexpected_charge",
        providerJobId: args.jobId,
      });
      return { settled: true };
    }
    const site = await reportingUrlOf(ctx, org);
    const siteUrls = site ? [site] : [];
    const now = Date.now();
    let accepted = 0;
    let rejected = args.rejectedLeads;
    for (const [index, raw] of args.leads.slice(0, LIMITS.maxLeadsPerRun).entries()) {
      const cleaned = sanitizeProviderLead(raw);
      if (!cleaned.ok) {
        rejected++;
        continue;
      }
      const lead = cleaned.lead;
      const pk = lead.profileUrl ? profileKey(lead.profileUrl) : null;
      const keys = await suppressionKeys({
        profileKey: pk,
        displayName: lead.name,
        employer: lead.organization ?? NOT_STATED,
        targetOrganizationId: org._id,
      });
      if (await suppressedAny(ctx, run.workspaceId, keys)) {
        rejected++;
        continue;
      }
      const professionalId = await upsertProfessional(ctx, {
        workspaceId: run.workspaceId,
        name: lead.name,
        profileKey: pk,
        profileUrl: pk ? lead.profileUrl : undefined,
        targetOrganizationId: org._id,
        origin,
        actor: run.startedBy,
        now,
      });
      if (professionalId === null) {
        rejected++;
        continue;
      }
      const employerName = (lead.organization ?? NOT_STATED).slice(0, LIMITS.organization);
      const employerNormalized = normalizeEmployer(employerName);
      const affiliations = await ctx.db
        .query("affiliations")
        .withIndex("by_professional", (q) => q.eq("professionalId", professionalId))
        .collect();
      const existing = affiliations.find(
        (a) => a.targetOrganizationId === org._id && a.employerNormalized === employerNormalized,
      );
      const roleCategory = classifyRole(lead.title);
      let affiliationId: Id<"affiliations">;
      if (existing) {
        affiliationId = existing._id;
        await ctx.db.patch(existing._id, {
          title: lead.title,
          roleCategory,
          observedAt: now,
          runId: run._id,
        });
      } else {
        affiliationId = await ctx.db.insert("affiliations", {
          workspaceId: run.workspaceId,
          professionalId,
          targetOrganizationId: org._id,
          employerName,
          employerNormalized,
          title: lead.title,
          roleCategory,
          reviewState: "unreviewed",
          observedAt: now,
          runId: run._id,
          origin,
        });
      }
      for (const claim of args.claims.filter((x) => x.leadIndex === index)) {
        await upsertClaim(ctx, {
          workspaceId: run.workspaceId,
          affiliationId,
          runId: run._id,
          siteUrls,
          claim,
        });
      }
      accepted++;
    }
    await settle(ctx, run, {
      status: "completed",
      billing: known,
      providerJobId: args.jobId,
      counts: { leads: args.leads.length + args.rejectedLeads, accepted, rejected },
    });
    return { settled: true };
  },
});

async function upsertProfessional(
  ctx: MutationCtx,
  a: {
    workspaceId: Id<"workspaces">;
    name: string;
    profileKey: string | null;
    profileUrl: string | undefined;
    targetOrganizationId: Id<"organizations">;
    origin: Origin;
    actor: string;
    now: number;
  },
): Promise<Id<"professionals"> | null> {
  const normalized = normalizeName(a.name);
  const pool = new Map<Id<"professionals">, Doc<"professionals">>();
  const key = a.profileKey;
  if (key) {
    const byKey = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_profile", (q) =>
        q.eq("workspaceId", a.workspaceId).eq("profileKey", key),
      )
      .collect();
    for (const p of byKey) pool.set(p._id, p);
  }
  const byName = await ctx.db
    .query("professionals")
    .withIndex("by_workspace_name", (q) =>
      q.eq("workspaceId", a.workspaceId).eq("normalizedName", normalized),
    )
    .collect();
  for (const p of byName) pool.set(p._id, p);
  // Beacon team members are never prospects (D46): a lead that matches one by profile key is dropped.
  for (const p of pool.values()) {
    if (p.kind === "beacon_member" && key && p.profileKey === key) return null;
  }
  // A suppressed person is excluded from identity resolution, so without this check a re-run would
  // create a fresh unsuppressed duplicate. Match by profile key, or by name plus this target ACO.
  for (const p of pool.values()) {
    if (p.suppressedAt === undefined) continue;
    const sameKey = !!key && p.profileKey === key;
    const affs = await ctx.db
      .query("affiliations")
      .withIndex("by_professional", (q) => q.eq("professionalId", p._id))
      .collect();
    if (sameKey || affs.some((x) => x.targetOrganizationId === a.targetOrganizationId)) return null;
  }
  const existing: ExistingPerson[] = [];
  for (const p of pool.values()) {
    const affs = await ctx.db
      .query("affiliations")
      .withIndex("by_professional", (q) => q.eq("professionalId", p._id))
      .collect();
    existing.push({
      id: p._id,
      workspaceId: p.workspaceId,
      displayName: p.displayName,
      normalizedName: p.normalizedName,
      ...(p.profileKey ? { profileKey: p.profileKey } : {}),
      origin: p.origin,
      targetOrganizationIds: affs.map((x) => x.targetOrganizationId),
      suppressed: p.suppressedAt !== undefined,
    });
  }
  const decision = resolveIdentity(
    {
      workspaceId: a.workspaceId,
      displayName: a.name,
      ...(key ? { profileKey: key } : {}),
      targetOrganizationId: a.targetOrganizationId,
      origin: a.origin,
    },
    existing,
  );
  if (decision.action === "merge") {
    const keep = pool.get(decision.personId as Id<"professionals">);
    if (keep) {
      await ctx.db.patch(keep._id, {
        updatedAt: a.now,
        ...(key && !keep.profileKey
          ? { profileKey: key, ...(a.profileUrl ? { profileUrl: a.profileUrl } : {}) }
          : {}),
      });
      return keep._id;
    }
  }
  return ctx.db.insert("professionals", {
    workspaceId: a.workspaceId,
    displayName: a.name,
    normalizedName: normalized,
    ...(key ? { profileKey: key } : {}),
    ...(a.profileUrl ? { profileUrl: a.profileUrl } : {}),
    kind: "external",
    origin: a.origin,
    ...(decision.action === "create" && decision.conflictOf
      ? { identityConflictOf: decision.conflictOf as Id<"professionals"> }
      : {}),
    createdBy: a.actor,
    createdAt: a.now,
    updatedAt: a.now,
  });
}

async function upsertClaim(
  ctx: MutationCtx,
  a: {
    workspaceId: Id<"workspaces">;
    affiliationId: Id<"affiliations">;
    runId: Id<"leadershipRuns">;
    siteUrls: string[];
    claim: {
      claimType: Doc<"evidenceClaims">["claimType"];
      url: string;
      excerpt: string;
      verification: Doc<"evidenceClaims">["verification"];
      checkedAt: number;
    };
  },
): Promise<void> {
  const url = sanitizeUrl(a.claim.url);
  const source = url ? classifySource(url, a.siteUrls) : null;
  if (!url || !source) return;
  // A provider-only source (LinkedIn) is never fetched, so it can never be machine-verified; a
  // reviewer confirmation cannot arrive through discovery.
  const verification =
    source.kind === "provider" || a.claim.verification === "reviewer_confirmed"
      ? "not_checked"
      : a.claim.verification;
  const excerpt = stripContactPatterns(a.claim.excerpt).slice(0, LIMITS.excerpt);
  const rows = await ctx.db
    .query("evidenceClaims")
    .withIndex("by_affiliation", (q) => q.eq("affiliationId", a.affiliationId))
    .collect();
  const same = rows.find((r) => r.url === url && r.claimType === a.claim.claimType);
  if (same?.verification === "reviewer_confirmed") return; // a re-run never overwrites a human confirmation
  const fields = {
    sourceKind: source.kind,
    domain: source.domain,
    excerpt,
    verification,
    checkedAt: a.claim.checkedAt,
    runId: a.runId,
  };
  if (same) await ctx.db.patch(same._id, fields);
  else {
    await ctx.db.insert("evidenceClaims", {
      workspaceId: a.workspaceId,
      affiliationId: a.affiliationId,
      claimType: a.claim.claimType,
      url,
      ...fields,
    });
  }
}

export const failRun = internalMutation({
  args: {
    runId: v.id("leadershipRuns"),
    code: v.string(),
    billing: billingV,
    jobId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run) return { settled: false };
    const partial = args.code === "timed_out" && !!args.jobId;
    return {
      settled: await settle(ctx, run, {
        status: partial ? "partial" : "failed",
        billing: args.billing,
        errorCode: args.code.slice(0, 40),
        ...(args.jobId ? { providerJobId: args.jobId } : {}),
      }),
    };
  },
});

/** A run that never started because the batch halted: its reservation is released and nothing is charged. */
export const skipRun = internalMutation({
  args: { runId: v.id("leadershipRuns"), errorCode: v.string() },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (run?.status !== "queued") return { settled: false };
    return {
      settled: await settle(ctx, run, {
        status: "skipped_budget",
        billing: { kind: "none" },
        errorCode: args.errorCode.slice(0, 40),
      }),
    };
  },
});

/** Safety net: a workflow that ends with unfinished runs never leaves a reservation behind or under-counts spend. */
export const onBatchComplete = internalMutation({
  args: { workflowId: v.any(), result: v.any(), context: v.any() },
  handler: async (ctx, args) => {
    const runIds = (args.context as { runIds: Id<"leadershipRuns">[] }).runIds;
    for (const id of runIds) {
      const run = await ctx.db.get(id);
      if (!run) continue;
      if (run.status === "running") {
        await settle(ctx, run, {
          status: "failed",
          billing: { kind: "unknown" },
          errorCode: "workflow_ended_unexpectedly",
        });
      } else if (run.status === "queued") {
        await settle(ctx, run, {
          status: "failed",
          billing: { kind: "none" },
          errorCode: "workflow_ended_before_start",
        });
      }
    }
  },
});

/** Operator-only (bunx convex run): sets the live credit limit. There is no public path to raise it. */
export const setBudgetLimit = internalMutation({
  args: { workspaceId: v.id("workspaces"), limitTenths: v.number() },
  handler: async (ctx, args) => {
    if (!Number.isInteger(args.limitTenths) || args.limitTenths < 0) {
      fail("INVALID_INPUT", "Limit must be a non-negative integer.");
    }
    const budget = await budgetOf(ctx, args.workspaceId);
    if (budget)
      await ctx.db.patch(budget._id, { limitTenths: args.limitTenths, updatedAt: Date.now() });
    else {
      await ctx.db.insert("providerBudgets", {
        workspaceId: args.workspaceId,
        provider: "sixtyfour",
        limitTenths: args.limitTenths,
        spentTenths: 0,
        reservedTenths: 0,
        updatedAt: Date.now(),
      });
    }
  },
});

// ---------------------------------------------------------------- reads

export const listRuns = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.optional(v.id("organizations")) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const orgId = args.organizationId;
    const rows = orgId
      ? await ctx.db
          .query("leadershipRuns")
          .withIndex("by_org_time", (q) => q.eq("organizationId", orgId))
          .order("desc")
          .take(20)
      : await ctx.db
          .query("leadershipRuns")
          .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
          .order("desc")
          .take(50);
    return rows
      .filter((r) => r.workspaceId === args.workspaceId)
      .map((r) => ({
        runId: r._id,
        organizationId: r.organizationId,
        status: r.status,
        provider: r.provider,
        creditTenths: r.creditTenths,
        reservedTenths: r.reservedTenths,
        errorCode: r.errorCode ?? null,
        counts: r.counts ?? null,
        startedAt: r.startedAt,
        completedAt: r.completedAt ?? null,
      }));
  },
});

export const budgetStatus = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const b = await budgetOf(ctx, args.workspaceId);
    return {
      liveEnabled: !!b && b.limitTenths > 0,
      limitTenths: b?.limitTenths ?? 0,
      spentTenths: b?.spentTenths ?? 0,
      reservedTenths: b?.reservedTenths ?? 0,
    };
  },
});

/** People for one ACO with eligibility derived at read time. Suppressed people never appear. */
export const listPeople = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const affs = await ctx.db
      .query("affiliations")
      .withIndex("by_workspace_target", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("targetOrganizationId", args.organizationId),
      )
      .take(100);
    const now = Date.now();
    const out = [];
    for (const a of affs) {
      const p = await ctx.db.get(a.professionalId);
      if (!p || p.workspaceId !== args.workspaceId || p.suppressedAt !== undefined) continue;
      const claims = await ctx.db
        .query("evidenceClaims")
        .withIndex("by_affiliation", (q) => q.eq("affiliationId", a._id))
        .collect();
      const eligibility = eligibilityOf(a, p, claims, now);
      out.push({
        professionalId: p._id,
        affiliationId: a._id,
        displayName: p.displayName,
        title: a.title,
        employer: a.employerName,
        roleCategory: a.roleCategory,
        reviewState: a.reviewState,
        origin: p.origin,
        profileUrl: p.profileUrl ?? null,
        identityConflict: p.identityConflictOf !== undefined,
        eligibility: eligibility.class,
        reasons: eligibility.reasons,
        claims: claims.map((c) => ({
          claimId: c._id,
          claimType: c.claimType,
          sourceKind: c.sourceKind,
          url: c.url,
          domain: c.domain,
          excerpt: c.excerpt,
          reviewerRationale: c.reviewerRationale ?? null,
          verification: c.verification,
          checkedAt: c.checkedAt,
          confirmedBy: c.confirmedBy ?? null,
        })),
      });
    }
    return out;
  },
});

// ---------------------------------------------------------------- reviewer actions

/** A reviewer asserts a claim that could not be machine-checked. Needs a source URL; records who and when. */
export const confirmClaim = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    claimId: v.id("evidenceClaims"),
    sourceUrl: v.string(),
    /** What the source shows, in the reviewer's words (20-280 characters). Stored as the claim excerpt. */
    rationale: v.string(),
    /** The reviewer attests the source names this person in a role within the ACO itself. Only a
     * first-party or official source can carry that attestation. */
    asResponsibility: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, REVIEW_ROLES);
    const claim = assertOwned(await ctx.db.get(args.claimId), args.workspaceId);
    const aff = assertOwned(await ctx.db.get(claim.affiliationId), args.workspaceId);
    const org = assertOwned(await ctx.db.get(aff.targetOrganizationId), args.workspaceId);
    const url = sanitizeUrl(args.sourceUrl);
    const site = await reportingUrlOf(ctx, org);
    const source = url ? classifySource(url, site ? [site] : []) : null;
    if (!url || !source) fail("INVALID_INPUT", "A valid https source URL is required.");
    if (claim.verification === "verified")
      fail("CONFLICT", "This claim is already machine-verified.");
    // A URL and an attestation are not enough on their own: the reviewer must say what the page shows,
    // and an ACO-role attestation needs a source the ACO itself (or an official body) published.
    const rationale = stripContactPatterns(args.rationale).slice(0, LIMITS.excerpt);
    if (rationale.length < 20) {
      fail("INVALID_INPUT", "Describe what the source shows (at least 20 characters).");
    }
    if (args.asResponsibility && source.kind !== "first_party" && source.kind !== "official") {
      fail(
        "INVALID_INPUT",
        "An ACO role can only be attested from a first-party or official source.",
      );
    }
    const now = Date.now();
    await ctx.db.patch(claim._id, {
      verification: "reviewer_confirmed",
      url,
      domain: source.domain,
      sourceKind: source.kind,
      reviewerRationale: rationale,
      // A source excerpt belongs to the page it was read from; a reviewer pointing at another page must not
      // leave the old text attached to the new link.
      ...(url !== claim.url ? { excerpt: "" } : {}),
      ...(args.asResponsibility ? { claimType: "responsibility" as const } : {}),
      confirmedBy: identity.tokenIdentifier,
      confirmedAt: now,
      checkedAt: now,
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "leadership.claim_confirmed",
      String(claim._id),
      source.domain,
    );
    return { ok: true as const };
  },
});

export const setReviewState = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    affiliationId: v.id("affiliations"),
    state: v.union(v.literal("confirmed"), v.literal("rejected"), v.literal("unreviewed")),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, REVIEW_ROLES);
    const aff = assertOwned(await ctx.db.get(args.affiliationId), args.workspaceId);
    await ctx.db.patch(aff._id, {
      reviewState: args.state,
      reviewedBy: identity.tokenIdentifier,
      reviewedAt: Date.now(),
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      `leadership.review_${args.state}`,
      String(aff._id),
    );
    return { ok: true as const };
  },
});

/** The only way an identity conflict is cleared: a named reviewer decides. No ingestion or re-run clears it. */
export const resolveIdentityConflict = mutation({
  args: { workspaceId: v.id("workspaces"), professionalId: v.id("professionals") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, REVIEW_ROLES);
    const p = assertOwned(await ctx.db.get(args.professionalId), args.workspaceId);
    if (p.identityConflictOf === undefined) return { ok: true as const };
    await ctx.db.patch(p._id, { identityConflictOf: undefined, updatedAt: Date.now() });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "leadership.conflict_resolved",
      String(p._id),
    );
    return { ok: true as const };
  },
});

/** Admin only. Stores hashed keys so the person is never re-created, and hides them from every read. */
export const suppressProfessional = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    professionalId: v.id("professionals"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const p = assertOwned(await ctx.db.get(args.professionalId), args.workspaceId);
    const affs = await ctx.db
      .query("affiliations")
      .withIndex("by_professional", (q) => q.eq("professionalId", p._id))
      .collect();
    const now = Date.now();
    await recordSuppressions(ctx, {
      workspaceId: args.workspaceId,
      keys: await personSuppressionKeys(p, affs),
      reason: args.reason,
      actor: identity.tokenIdentifier,
      now,
    });
    await ctx.db.patch(p._id, { suppressedAt: now, updatedAt: now });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "leadership.suppressed",
      String(p._id),
    );
    return { ok: true as const };
  },
});
