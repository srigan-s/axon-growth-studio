import { v } from "convex/values";
import { sha256Hex } from "../domain/hash";
import { assembleBrief } from "../domain/outreach/brief";
import { type ApprovalState, approvalState, type OutreachContent } from "../domain/outreach/types";
import { validateOutreach } from "../domain/outreach/validate";
import {
  AI_MODEL,
  type BudgetState,
  canReserve,
  HARD_BUDGET_LIMIT_MICROS,
  MAX_REAL_RESEARCH_RUNS,
  OUTREACH_RESERVE_MICROS,
} from "../domain/research/budget";
import type { ResearchResult } from "../domain/research/types";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  query,
} from "./_generated/server";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { loadOrgContext } from "./lib/orgContext";

const contentValidator = v.object({
  subject: v.string(),
  body: v.string(),
  discoveryQuestions: v.array(v.string()),
});

const hashOf = (content: OutreachContent) => sha256Hex(JSON.stringify(content));

/** Statements a draft may rely on: only findings that are eligible evidence under the current policy. */
const factText = (result: ResearchResult | null, eligibleIds: readonly string[]): string =>
  (result?.findings ?? [])
    .filter((f) => eligibleIds.includes(f.id))
    .map((f) => f.statement)
    .join("\n");

/**
 * Facts a draft may be written from: medium or high confidence findings that are eligible evidence.
 * The one rule behind the view flag, the request guard and the model input.
 */
const draftableFacts = (result: ResearchResult | null, eligibleIds: readonly string[]) =>
  (result?.findings ?? []).filter(
    (f) => f.kind === "fact" && f.confidence !== "low" && eligibleIds.includes(f.id),
  );

export const NO_EVIDENCE_REASON =
  "Verified supporting evidence is required before generating outreach.";

async function ownedOrg(
  ctx: MutationCtx | import("./_generated/server").QueryCtx,
  workspaceId: Id<"workspaces">,
  id: Id<"organizations">,
) {
  const org = await ctx.db.get(id);
  if (!org || org.workspaceId !== workspaceId) fail("NOT_FOUND", "Resource not found.");
  return org;
}

async function latestDraft(
  ctx: import("./_generated/server").QueryCtx,
  organizationId: Id<"organizations">,
): Promise<Doc<"outreachDrafts"> | null> {
  return ctx.db
    .query("outreachDrafts")
    .withIndex("by_org_version", (q) => q.eq("organizationId", organizationId))
    .order("desc")
    .first();
}

export type OutreachView = {
  hasResearch: boolean;
  /** False when no eligible supporting evidence exists; generation is then refused by the server. */
  canGenerate: boolean;
  draft: {
    id: Id<"outreachDrafts">;
    version: number;
    source: "model" | "human_edit";
    content: OutreachContent;
    createdAt: number;
    costMicros: number;
    model: string | null;
    /** current: written against today's evidence. outdated: evidence changed since. unrecorded: older draft with no recorded basis. */
    basis: "current" | "outdated" | "unrecorded";
  } | null;
  approval: ApprovalState;
  history: {
    version: number;
    source: "model" | "human_edit";
    createdAt: number;
    createdBy: string;
    basis: "current" | "outdated" | "unrecorded";
  }[];
  approvedBriefMarkdown: string | null;
  briefMarkdown: string;
  fingerprint: string;
};

/** Server-side rule: a draft may be approved only if it was written or reviewed against the current evidence. */
export function draftBasis(
  d: { evidenceFingerprint?: string | undefined },
  fingerprint: string,
): "current" | "outdated" | "unrecorded" {
  if (d.evidenceFingerprint === undefined) return "unrecorded";
  return d.evidenceFingerprint === fingerprint ? "current" : "outdated";
}

export const getForOrganization = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args): Promise<OutreachView> => {
    await requireMember(ctx, args.workspaceId);
    const org = await ownedOrg(ctx, args.workspaceId, args.organizationId);
    const oc = await loadOrgContext(ctx, org);
    const draft = await latestDraft(ctx, org._id);
    const latestApproval = await ctx.db
      .query("approvals")
      .withIndex("by_org_time", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .first();
    const approval = approvalState(
      latestApproval
        ? {
            id: String(latestApproval._id),
            contentHash: latestApproval.contentHash,
            fingerprint: latestApproval.fingerprint,
            approvedAt: latestApproval.approvedAt,
            approvedBy: latestApproval.approvedBy,
            revoked: latestApproval.revokedAt !== undefined,
          }
        : null,
      { contentHash: draft?.contentHash ?? "none", fingerprint: oc.fingerprintKey },
    );
    const briefMarkdown = assembleBrief({
      org,
      qualification: oc.qualification,
      research:
        oc.run && oc.result
          ? {
              runId: String(oc.run._id),
              model: oc.run.model,
              completedAt: new Date(oc.run.completedAt ?? oc.run.startedAt).toISOString(),
              result: oc.result,
            }
          : null,
      content: draft?.content ?? null,
      opportunities: oc.opportunities,
      eligibleFindingIds: oc.eligibleFindingIds,
      generatedAt: new Date().toISOString(),
    });
    return {
      hasResearch: oc.run !== null,
      canGenerate: draftableFacts(oc.result, oc.eligibleFindingIds).length > 0,
      draft: draft
        ? {
            id: draft._id,
            version: draft.version,
            source: draft.source,
            content: draft.content,
            createdAt: draft.createdAt,
            costMicros: draft.costMicros,
            model: draft.model ?? null,
            basis: draftBasis(draft, oc.fingerprintKey),
          }
        : null,
      approval,
      history: (
        await ctx.db
          .query("outreachDrafts")
          .withIndex("by_org_version", (q) => q.eq("organizationId", org._id))
          .order("desc")
          .take(10)
      ).map((d) => ({
        version: d.version,
        source: d.source,
        createdAt: d.createdAt,
        createdBy: d.source === "model" ? "model" : "reviewer",
        basis: draftBasis(d, oc.fingerprintKey),
      })),
      approvedBriefMarkdown:
        latestApproval && !latestApproval.revokedAt ? latestApproval.briefMarkdown : null,
      briefMarkdown,
      fingerprint: oc.fingerprintKey,
    };
  },
});

/** Reserve + schedule one model call. Not a "research run": it does not count toward the run cap. */
async function beginDraft(
  ctx: MutationCtx,
  args: { workspaceId: Id<"workspaces">; organizationId: Id<"organizations">; actor: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const org = await ownedOrg(ctx, args.workspaceId, args.organizationId);
  const oc = await loadOrgContext(ctx, org);
  if (!oc.run)
    return {
      ok: false,
      reason: "Run research first: drafts are written only from verified findings.",
    };
  // Refuse before reserving anything: with no eligible evidence there is nothing to write from.
  if (draftableFacts(oc.result, oc.eligibleFindingIds).length === 0)
    return { ok: false, reason: NO_EVIDENCE_REASON };
  const budget = await ctx.db
    .query("aiBudget")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
    .unique();
  if (!budget) return { ok: false, reason: "No AI budget has been initialised." };
  if (budget.reservedMicros > 0)
    return { ok: false, reason: "Another AI operation is in progress." };
  const state: BudgetState = {
    limitMicros: Math.min(budget.limitMicros, HARD_BUDGET_LIMIT_MICROS),
    spentMicros: budget.spentMicros,
    reservedMicros: budget.reservedMicros,
    realRunsStarted: budget.realRunsStarted,
    realRunsLimit: Math.min(budget.realRunsLimit, MAX_REAL_RESEARCH_RUNS),
  };
  const decision = canReserve(state, OUTREACH_RESERVE_MICROS, false);
  if (!decision.ok)
    return { ok: false, reason: "The AI budget cannot safely cover another draft." };
  const now = Date.now();
  await ctx.db.patch(budget._id, {
    reservedMicros: budget.reservedMicros + OUTREACH_RESERVE_MICROS,
    updatedAt: now,
  });
  await ctx.db.insert("aiUsageEvents", {
    workspaceId: args.workspaceId,
    kind: "reserve",
    micros: OUTREACH_RESERVE_MICROS,
    note: "outreach draft",
    at: now,
  });
  await ctx.scheduler.runAfter(0, internal.outreachActions.generate, {
    workspaceId: args.workspaceId,
    organizationId: args.organizationId,
    actor: args.actor,
  });
  await audit(ctx, args.workspaceId, args.actor, "outreach.draft_requested", org.externalId);
  return { ok: true };
}

export const requestDraft = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    return beginDraft(ctx, { ...args, actor: identity.tokenIdentifier });
  },
});

export const operatorRequestDraft = internalMutation({
  args: { workspaceId: v.id("workspaces"), externalId: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_workspace_key", (q) =>
        q
          .eq("workspaceId", args.workspaceId)
          .eq("namespace", "mssp")
          .eq("externalId", args.externalId),
      )
      .unique();
    if (!org) fail("NOT_FOUND", "Organization not found.");
    return beginDraft(ctx, {
      workspaceId: args.workspaceId,
      organizationId: org._id,
      actor: "operator",
    });
  },
});

/** Inputs for the model call: verified facts and opportunities only. */
export const loadDraftInput = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org) return null;
    const oc = await loadOrgContext(ctx, org);
    if (!oc.result || !oc.run) return null;
    return {
      name: org.name,
      states: org.states,
      researchRunId: oc.run._id,
      facts: draftableFacts(oc.result, oc.eligibleFindingIds).map((f) => ({
        statement: f.statement,
        evidenceDate: f.evidenceDate,
        topic: f.topic,
      })),
      // A research opportunity is passed on only when every finding behind it is eligible evidence.
      opportunities: oc.result.opportunities
        .filter((o) => o.findingIds.every((id) => oc.eligibleFindingIds.includes(id)))
        .map((o) => ({
          title: o.title,
          basis: o.basis,
          rationale: o.rationale,
        })),
      capabilities: oc.opportunities.map((c) => ({
        capability: c.capability,
        strength: c.strength,
        whyRelevant: c.whyRelevant,
      })),
      factText: factText(oc.result, oc.eligibleFindingIds),
    };
  },
});

export const settleDraft = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    actor: v.string(),
    researchRunId: v.optional(v.id("researchRuns")),
    content: v.optional(contentValidator),
    costMicros: v.number(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const budget = await ctx.db
      .query("aiBudget")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    const now = Date.now();
    if (budget) {
      await ctx.db.patch(budget._id, {
        reservedMicros: Math.max(0, budget.reservedMicros - OUTREACH_RESERVE_MICROS),
        spentMicros: budget.spentMicros + args.costMicros,
        updatedAt: now,
      });
    }
    await ctx.db.insert("aiUsageEvents", {
      workspaceId: args.workspaceId,
      kind: "outreach",
      micros: args.costMicros,
      ...(args.error ? { note: args.error } : {}),
      at: now,
    });
    if (!args.content || !args.researchRunId) return { saved: false };
    const prev = await latestDraft(ctx, args.organizationId);
    const orgDoc = await ctx.db.get(args.organizationId);
    const ocNow = orgDoc ? await loadOrgContext(ctx, orgDoc) : null;
    await ctx.db.insert("outreachDrafts", {
      workspaceId: args.workspaceId,
      organizationId: args.organizationId,
      researchRunId: args.researchRunId,
      ...(ocNow
        ? {
            evidenceFingerprint: ocNow.fingerprintKey,
            policyVersion: ocNow.qualification.policyVersion,
            strategyRevision: ocNow.qualification.strategyRevision,
          }
        : {}),
      version: (prev?.version ?? 0) + 1,
      source: "model",
      content: args.content,
      contentHash: await hashOf(args.content),
      createdBy: args.actor,
      costMicros: args.costMicros,
      model: AI_MODEL,
      createdAt: now,
    });
    return { saved: true };
  },
});

/** Human edit: validated with the same rules as model output; creates a new version (history kept). */
export const saveEdit = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    content: contentValidator,
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    const org = await ownedOrg(ctx, args.workspaceId, args.organizationId);
    const oc = await loadOrgContext(ctx, org);
    if (!oc.run) fail("INVALID_INPUT", "Run research before drafting.");
    const checked = validateOutreach(args.content, factText(oc.result, oc.eligibleFindingIds));
    if (!checked.ok) return { ok: false as const, reason: checked.reason };
    const prev = await latestDraft(ctx, org._id);
    const id = await ctx.db.insert("outreachDrafts", {
      workspaceId: args.workspaceId,
      organizationId: org._id,
      researchRunId: oc.run._id,
      version: (prev?.version ?? 0) + 1,
      source: "human_edit",
      evidenceFingerprint: oc.fingerprintKey,
      policyVersion: oc.qualification.policyVersion,
      strategyRevision: oc.qualification.strategyRevision,
      content: checked.value,
      contentHash: await hashOf(checked.value),
      createdBy: identity.tokenIdentifier,
      costMicros: 0,
      createdAt: Date.now(),
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "outreach.edited",
      org.externalId,
      String(id),
    );
    return { ok: true as const };
  },
});

/** Human approval: snapshots the exact brief, content hash and evidence fingerprint. Immutable. */
export const approve = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    expectedDraftId: v.id("outreachDrafts"),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "reviewer"]);
    const org = await ownedOrg(ctx, args.workspaceId, args.organizationId);
    const draft = await latestDraft(ctx, org._id);
    if (!draft || draft._id !== args.expectedDraftId) {
      fail("CONFLICT", "The draft changed. Review the latest version before approving.");
    }
    const oc = await loadOrgContext(ctx, org);
    if (!oc.run || !oc.result) fail("INVALID_INPUT", "Approval requires a completed research run.");
    if (draftBasis(draft, oc.fingerprintKey) !== "current") {
      fail(
        "CONFLICT",
        "This draft was not written against the current evidence. Review it and save a reviewed version first.",
      );
    }
    const now = Date.now();
    const briefMarkdown = assembleBrief({
      org,
      qualification: oc.qualification,
      research: {
        runId: String(oc.run._id),
        model: oc.run.model,
        completedAt: new Date(oc.run.completedAt ?? oc.run.startedAt).toISOString(),
        result: oc.result,
      },
      content: draft.content,
      opportunities: oc.opportunities,
      eligibleFindingIds: oc.eligibleFindingIds,
      generatedAt: new Date(now).toISOString(),
    });
    const id = await ctx.db.insert("approvals", {
      workspaceId: args.workspaceId,
      organizationId: org._id,
      draftId: draft._id,
      contentHash: draft.contentHash,
      fingerprint: oc.fingerprintKey,
      briefMarkdown,
      briefHash: await sha256Hex(briefMarkdown),
      approvedBy: identity.tokenIdentifier,
      approvedAt: now,
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "outreach.approved",
      org.externalId,
      String(id),
    );
    return { approvalId: id };
  },
});

export const revoke = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "reviewer"]);
    const org = await ownedOrg(ctx, args.workspaceId, args.organizationId);
    const latest = await ctx.db
      .query("approvals")
      .withIndex("by_org_time", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .first();
    if (!latest || latest.revokedAt) return { revoked: false };
    await ctx.db.patch(latest._id, { revokedAt: Date.now() });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "outreach.approval_revoked",
      org.externalId,
      String(latest._id),
    );
    return { revoked: true };
  },
});
