import { v } from "convex/values";
import { onShortlist, starDecision } from "../domain/discovery/review";
import { APPROVAL_CHECK_LIMIT, APPROVAL_DRAFT_WINDOW } from "../domain/outreach/hubStatus";
import { approvalState } from "../domain/outreach/types";
import { RESEARCH_RESERVE_MICROS } from "../domain/research/budget";
import type { ResearchResult } from "../domain/research/types";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, type QueryCtx, query } from "./_generated/server";
import { loadEnrichment } from "./enrichmentRead";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { loadOrgContext, type OrgContext } from "./lib/orgContext";
import { applyDecision, effectiveStateOf } from "./lib/review";
import { loadActiveStrategy } from "./lib/strategy";

const orgRef = (o: Doc<"organizations"> | null) => ({
  organizationId: o?._id ?? null,
  externalId: o?.externalId ?? "",
  name: o?.name ?? "Unknown organization",
});

async function orgMap(ctx: QueryCtx, ids: Id<"organizations">[]) {
  const map = new Map<string, Doc<"organizations"> | null>();
  for (const id of new Set(ids)) map.set(String(id), await ctx.db.get(id));
  return map;
}

/** Everything the agent-activity views show, from persisted records only. Absent telemetry stays null. */
export const activity = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.optional(v.id("organizations")) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const orgId = args.organizationId;
    if (orgId) {
      const o = await ctx.db.get(orgId);
      if (!o || o.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
    }
    const runs = orgId
      ? await ctx.db
          .query("researchRuns")
          .withIndex("by_org_time", (q) => q.eq("organizationId", orgId))
          .order("desc")
          .take(20)
      : await ctx.db
          .query("researchRuns")
          .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
          .order("desc")
          .take(30);
    const drafts = orgId
      ? await ctx.db
          .query("outreachDrafts")
          .withIndex("by_org_version", (q) => q.eq("organizationId", orgId))
          .order("desc")
          .take(30)
      : await ctx.db
          .query("outreachDrafts")
          .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
          .order("desc")
          .take(30);
    const approvals = orgId
      ? await ctx.db
          .query("approvals")
          .withIndex("by_org_time", (q) => q.eq("organizationId", orgId))
          .order("desc")
          .take(30)
      : await ctx.db
          .query("approvals")
          .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
          .order("desc")
          .take(30);
    const orgs = await orgMap(ctx, [
      ...runs.map((r) => r.organizationId),
      ...drafts.map((d) => d.organizationId),
      ...approvals.map((a) => a.organizationId),
    ]);
    const runViews = [];
    for (const r of runs) {
      const checks = await ctx.db
        .query("evidenceChecks")
        .withIndex("by_run", (q) => q.eq("runId", r._id))
        .take(500);
      const counts: Record<string, number> = {};
      for (const c of checks) counts[c.outcome] = (counts[c.outcome] ?? 0) + 1;
      const result = (r.result as ResearchResult | undefined) ?? null;
      runViews.push({
        id: String(r._id),
        ...orgRef(orgs.get(String(r.organizationId)) ?? null),
        status: r.status,
        mode: r.mode,
        model: r.model,
        startedAt: r.startedAt,
        completedAt: r.completedAt ?? null,
        costMicros: r.costMicros,
        reservedMicros: r.mode === "live" ? (r.reservedMicros ?? RESEARCH_RESERVE_MICROS) : null,
        usage: (r.usage as Record<string, number> | undefined) ?? null,
        findings: result ? result.findings.length : null,
        rejected: result?.rejected ?? null,
        checks: checks.length > 0 ? counts : null,
        error: r.error ?? null,
      });
    }
    return {
      runs: runViews,
      drafts: drafts.map((d) => ({
        id: String(d._id),
        ...orgRef(orgs.get(String(d.organizationId)) ?? null),
        version: d.version,
        source: d.source,
        createdAt: d.createdAt,
        costMicros: d.costMicros,
        model: d.model ?? null,
      })),
      approvals: approvals.map((a) => ({
        id: String(a._id),
        ...orgRef(orgs.get(String(a.organizationId)) ?? null),
        approvedAt: a.approvedAt,
        revokedAt: a.revokedAt ?? null,
      })),
    };
  },
});

/**
 * The newest outreach drafts of the workspace, grouped by organization (newest first). Only the first
 * APPROVAL_CHECK_LIMIT organizations are evaluated; `truncated` says more existed than were checked.
 * The newest draft of an organization is its first occurrence, because the window is newest-first.
 */
async function newestDrafts(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const drafts = await ctx.db
    .query("outreachDrafts")
    .withIndex("by_workspace_time", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .take(APPROVAL_DRAFT_WINDOW);
  const latest = new Map<string, Doc<"outreachDrafts">>();
  for (const d of drafts)
    if (!latest.has(String(d.organizationId))) latest.set(String(d.organizationId), d);
  const all = [...latest.values()];
  return {
    drafts,
    latest: all,
    evaluated: all
      .slice(0, APPROVAL_CHECK_LIMIT)
      .map((d) => ({ organizationId: d.organizationId, contentHash: d.contentHash })),
    truncated: all.length > APPROVAL_CHECK_LIMIT || drafts.length >= APPROVAL_DRAFT_WINDOW,
  };
}

/** The one rule for a draft's approval state: the latest approval record against the current draft and evidence. */
async function approvalStateFor(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  contentHash: string,
  oc: OrgContext,
): Promise<"approved" | "stale" | "none"> {
  const last = await ctx.db
    .query("approvals")
    .withIndex("by_org_time", (q) => q.eq("organizationId", org._id))
    .order("desc")
    .first();
  return approvalState(
    last
      ? {
          id: String(last._id),
          contentHash: last.contentHash,
          fingerprint: last.fingerprint,
          approvedAt: last.approvedAt,
          approvedBy: last.approvedBy,
          revoked: last.revokedAt !== undefined,
        }
      : null,
    { contentHash, fingerprint: oc.fingerprintKey },
  ).state;
}

/**
 * Outreach hub rows: the newest draft of each organization with an authoritative approval state from
 * approvalState. Bounded: 60 draft reads, at most 25 organizations evaluated (one approval read and one
 * score each, one shared enrichment read). Drafts beyond that are returned as "unchecked", never approved.
 */
export const outreachHub = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const { latest, truncated } = await newestDrafts(ctx, args.workspaceId);
    const checked = latest.slice(0, APPROVAL_CHECK_LIMIT);
    const enrichment = checked.length > 0 ? await loadEnrichment(ctx, args.workspaceId) : null;
    const strategy = await loadActiveStrategy(ctx, args.workspaceId);
    const orgs = await orgMap(
      ctx,
      latest.map((d) => d.organizationId),
    );
    const rows = [];
    for (const [i, d] of latest.entries()) {
      const org = orgs.get(String(d.organizationId)) ?? null;
      // Defence in depth: a draft is only shown for an organization of this workspace.
      if (!org || org.workspaceId !== args.workspaceId) continue;
      let approval: "approved" | "stale" | "none" | "unchecked" = "unchecked";
      if (enrichment && i < APPROVAL_CHECK_LIMIT) {
        approval = await approvalStateFor(
          ctx,
          org,
          d.contentHash,
          await loadOrgContext(ctx, org, enrichment, strategy),
        );
      }
      rows.push({
        id: String(d._id),
        ...orgRef(org),
        version: d.version,
        source: d.source,
        createdAt: d.createdAt,
        approval,
      });
    }
    return { drafts: rows, checked: checked.length, truncated };
  },
});

/** Real computed workspace stats and next actions. Nothing here is a forecast or a pipeline value. */
export const overview = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const wsId = args.workspaceId;
    // Enrichment is read once and each organization is scored once, however many sections use it.
    const enrichment = await loadEnrichment(ctx, wsId);
    const strategy = await loadActiveStrategy(ctx, wsId);
    const contexts = new Map<string, OrgContext>();
    const contextOf = async (org: Doc<"organizations">) => {
      const known = contexts.get(String(org._id));
      if (known) return known;
      const fresh = await loadOrgContext(ctx, org, enrichment, strategy);
      contexts.set(String(org._id), fresh);
      return fresh;
    };
    const active = (
      await ctx.db
        .query("organizations")
        .withIndex("by_workspace_key", (q) => q.eq("workspaceId", wsId).eq("namespace", "mssp"))
        .collect()
    ).filter((o) => o.rosterStatus === "active").length;
    // Researched organizations come from the per-organization summaries (newest first), not from a
    // window over the latest runs, so the count stays right however many runs the workspace has.
    const summaries = await ctx.db
      .query("researchSummaries")
      .withIndex("by_workspace_completed", (q) => q.eq("workspaceId", wsId))
      .order("desc")
      .take(1_000);
    const researchedRows = summaries.filter((r) => r.completedAt !== undefined);
    // Runs that predate the summary table have no summary row (research:backfillSummaries is
    // optional), so they are read from the newest runs and merged in. An organization that has a
    // summary row is never taken from here, so nothing is counted twice.
    const summarised = new Set(researchedRows.map((r) => String(r.organizationId)));
    const recentRuns = await ctx.db
      .query("researchRuns")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", wsId))
      .order("desc")
      .take(60);
    const legacy = new Map<string, Doc<"researchRuns">>();
    for (const r of recentRuns) {
      const key = String(r.organizationId);
      if (r.status === "completed" && r.result && !summarised.has(key) && !legacy.has(key))
        legacy.set(key, r);
    }
    const entries: {
      organizationId: Id<"organizations">;
      at: number;
      runId: Id<"researchRuns"> | null;
    }[] = [
      ...researchedRows.map((r) => ({
        organizationId: r.organizationId,
        at: r.completedAt ?? 0,
        runId: r.completedRunId ?? null,
      })),
      ...[...legacy.values()].map((r) => ({
        organizationId: r.organizationId,
        at: r.completedAt ?? r.startedAt,
        runId: r._id,
      })),
    ].sort((x, y) => y.at - x.at);
    const completed = (
      await Promise.all(entries.slice(0, 25).map((e) => (e.runId ? ctx.db.get(e.runId) : null)))
    ).filter((r): r is Doc<"researchRuns"> => r !== null && r.status === "completed");
    const researchedIds = entries.map((e) => e.organizationId);
    const shortlist = await ctx.db
      .query("shortlist")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", wsId))
      .take(200);
    const { drafts, evaluated, truncated } = await newestDrafts(ctx, wsId);
    const pending: {
      organizationId: Id<"organizations">;
      externalId: string;
      name: string;
      state: string;
    }[] = [];
    let approved = 0;
    for (const e of evaluated) {
      const org = await ctx.db.get(e.organizationId);
      if (!org) continue;
      const state = await approvalStateFor(ctx, org, e.contentHash, await contextOf(org));
      if (state === "approved") approved += 1;
      else
        pending.push({
          organizationId: org._id,
          externalId: org.externalId,
          name: org.name,
          state,
        });
    }
    const recent = [];
    const rollup = new Map<
      string,
      {
        capability: string;
        orgs: number;
        supported: number;
        indicative: number;
        contextOnly: number;
      }
    >();
    for (const id of researchedIds.slice(0, 25)) {
      const org = await ctx.db.get(id);
      const run = completed.find((r) => r.organizationId === id);
      if (!org || !run) continue;
      const oc = await contextOf(org);
      for (const c of oc.opportunities) {
        const row = rollup.get(c.capabilityId) ?? {
          capability: c.capability,
          orgs: 0,
          supported: 0,
          indicative: 0,
          contextOnly: 0,
        };
        row.orgs += 1;
        if (c.strength === "supported") row.supported += 1;
        else if (c.strength === "indicative") row.indicative += 1;
        else if (c.strength === "context_only") row.contextOnly += 1;
        rollup.set(c.capabilityId, row);
      }
      const findings = ((run.result as ResearchResult | undefined)?.findings ?? []).filter(
        (f) => f.kind === "fact",
      ).length;
      if (recent.length < 5) {
        recent.push({
          organizationId: id,
          externalId: org.externalId,
          name: org.name,
          completedAt: run.completedAt ?? run.startedAt,
          coverage: oc.qualification.coverage,
          observedFit: oc.qualification.observedFit,
          disposition: oc.qualification.disposition.label,
          facts: findings,
          eligible: oc.eligibleFindingIds.length,
        });
      }
    }
    const budgetDoc = await ctx.db
      .query("aiBudget")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", wsId))
      .unique();
    const shortlistNames = [];
    for (const row of shortlist.slice(0, 5)) {
      const o = await ctx.db.get(row.organizationId);
      if (o) shortlistNames.push({ organizationId: o._id, externalId: o.externalId, name: o.name });
    }
    const needsDraft = researchedIds.length - evaluated.length;
    const next: string[] = [];
    if (pending.length > 0)
      next.push(
        `Review ${pending.length} draft${pending.length === 1 ? "" : "s"} awaiting approval or re-approval.`,
      );
    if (needsDraft > 0)
      next.push(
        `${needsDraft} researched prospect${needsDraft === 1 ? "" : "s"} have no outreach draft yet.`,
      );
    if (researchedIds.length === 0)
      next.push("Shortlist prospects, then run research on the strongest candidates.");
    const approvals = await ctx.db
      .query("approvals")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", wsId))
      .order("desc")
      .take(30);
    const events = [
      ...recentRuns.flatMap((run) => {
        const at = run.status === "running" ? run.startedAt : run.completedAt;
        return at === undefined
          ? []
          : [
              {
                id: String(run._id),
                organizationId: run.organizationId,
                kind: "research" as const,
                title: run.status === "running" ? "Research started" : `Research ${run.status}`,
                at,
              },
            ];
      }),
      ...drafts.map((draft) => ({
        id: String(draft._id),
        organizationId: draft.organizationId,
        kind: "draft" as const,
        title: draft.source === "human_edit" ? "Outreach draft edited" : "Outreach draft created",
        at: draft.createdAt,
      })),
      ...approvals.flatMap((approval) => {
        const event = {
          id: String(approval._id),
          organizationId: approval.organizationId,
          kind: "approval" as const,
          title: "Outreach approved",
          at: approval.approvedAt,
        };
        return approval.revokedAt === undefined
          ? [event]
          : [
              event,
              {
                ...event,
                id: `${approval._id}-revoked`,
                title: "Outreach approval revoked",
                at: approval.revokedAt,
              },
            ];
      }),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 3);
    const eventOrgs = await orgMap(
      ctx,
      events.map((event) => event.organizationId),
    );
    const recentActivity = events.map(({ organizationId, ...event }) => ({
      ...event,
      organization: eventOrgs.get(organizationId)?.name ?? null,
    }));
    return {
      activeOrganizations: active,
      researched: researchedIds.length,
      shortlisted: shortlist.length,
      drafts: evaluated.length,
      approved,
      pending,
      outreachCoverage: { checked: evaluated.length, truncated },
      recent,
      recentActivity,
      nextActions: next,
      shortlistPreview: shortlistNames,
      opportunities: [...rollup.values()]
        .sort((x, y) => y.supported - x.supported || y.orgs - x.orgs)
        .slice(0, 4),
      budget: budgetDoc
        ? {
            limitMicros: budgetDoc.limitMicros,
            spentMicros: budgetDoc.spentMicros,
            reservedMicros: budgetDoc.reservedMicros,
            realRunsStarted: budgetDoc.realRunsStarted,
            realRunsLimit: budgetDoc.realRunsLimit,
          }
        : null,
    };
  },
});

export const shortlistList = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const rows = await ctx.db
      .query("shortlist")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(200);
    const enrichment = await loadEnrichment(ctx, args.workspaceId);
    const strategy = await loadActiveStrategy(ctx, args.workspaceId);
    const out = [];
    for (const r of rows) {
      const org = await ctx.db.get(r.organizationId);
      if (!org) continue;
      const oc = await loadOrgContext(ctx, org, enrichment, strategy);
      out.push({
        organizationId: org._id,
        externalId: org.externalId,
        name: org.name,
        states: org.states,
        addedAt: r.addedAt,
        coverage: oc.qualification.coverage,
        observedFit: oc.qualification.observedFit,
        disposition: oc.qualification.disposition.label,
        researched: oc.run !== null,
      });
    }
    return out;
  },
});

export const isShortlisted = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const row = await ctx.db
      .query("shortlist")
      .withIndex("by_workspace_org", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("organizationId", args.organizationId),
      )
      .first();
    return row !== null;
  },
});

/** Admin/analyst. Adds or removes an organization on the working shortlist. */
export const toggleShortlist = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
    // The star shares the review model: starring saves, un-starring returns the account to review.
    const { state } = await effectiveStateOf(ctx, args.workspaceId, args.organizationId);
    const applied = await applyDecision(ctx, {
      workspaceId: args.workspaceId,
      organizationId: args.organizationId,
      decision: starDecision(state),
      actor: identity.tokenIdentifier,
    });
    return { shortlisted: onShortlist(applied.state) };
  },
});

/** Operator: renames a workspace in place (same _id), e.g. to drop a "(local verification)" suffix. */
export const operatorRename = internalMutation({
  args: { workspaceId: v.id("workspaces"), name: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (name.length < 2 || name.length > 80) fail("INVALID_INPUT", "Name must be 2-80 characters.");
    const ws = await ctx.db.get(args.workspaceId);
    if (!ws) fail("NOT_FOUND", "Workspace not found.");
    await ctx.db.patch(args.workspaceId, { name });
    await audit(ctx, args.workspaceId, "operator", "workspace.renamed", String(args.workspaceId));
    return { renamed: true };
  },
});
