import { v } from "convex/values";
import { type Freshness, researchFreshness } from "../domain/discovery/freshness";
import { selectionKeyOf } from "../domain/discovery/keys";
import { effectiveState, isDismissReason, type ReviewState } from "../domain/discovery/review";
import { type Candidate, type SelectionResult, selectBatch } from "../domain/discovery/select";
import { STRATEGY_VERSION, type Strategy, validateStrategy } from "../domain/discovery/strategy";
import type { BatchView, DiscoveryRowView, InboxView } from "../domain/discovery/view";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, mutation, type QueryCtx, query } from "./_generated/server";
import { type EnrichmentSet, loadEnrichment } from "./enrichmentRead";
import { MAX_ORGANIZATIONS } from "./ingestionStore";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { applyDecision } from "./lib/review";
import { scoreOrg } from "./lib/scoredOrgs";
import { loadActiveStrategy } from "./lib/strategy";
import { loadResearchState } from "./research";

const strategyValidator = v.object({
  presetId: v.string(),
  states: v.array(v.string()),
  track: v.string(),
  minScaleTier: v.number(),
  requireEarnedSavings: v.boolean(),
  requireDifferentiatedVbc: v.boolean(),
  batchSize: v.number(),
  explorationPct: v.number(),
});

/** Bounded history reads. A workspace this far past the bound needs summaries, not bigger scans. */
const MAX_ITEMS_SCANNED = 5_000;
const MAX_INBOX_ROWS = 100;
const BATCHES_SHOWN = 10;

type Computed = {
  result: SelectionResult;
  selectionKey: string;
  snapshotIds: Id<"sourceSnapshots">[];
  /** Policy key and strategy revision the batch was scored under (provenance). */
  policyKey: string;
  strategyRevision: number;
};

/**
 * Everything discovery reads, loaded ONCE: active organizations, scoring enrichment, research
 * summaries, review states, shortlist and prior discovery items. Each organization is scored once.
 * No model call, no write. Shared by the `run` mutation and the read-only `dryRun` check.
 */
async function computeSelection(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  strategy: Strategy,
  now: number,
): Promise<Computed> {
  const orgs = (
    await ctx.db
      .query("organizations")
      .withIndex("by_workspace_status_name", (q) =>
        q.eq("workspaceId", workspaceId).eq("rosterStatus", "active"),
      )
      .take(MAX_ORGANIZATIONS + 1)
  ).slice(0, MAX_ORGANIZATIONS);
  const enrichment = await loadEnrichment(ctx, workspaceId);
  const research = await loadResearchState(ctx, workspaceId);
  const active = await loadActiveStrategy(ctx, workspaceId);
  const states = new Map(
    (
      await ctx.db
        .query("accountStates")
        .withIndex("by_workspace_org", (q) => q.eq("workspaceId", workspaceId))
        .take(MAX_ORGANIZATIONS)
    ).map((s) => [String(s.organizationId), s]),
  );
  const shortlisted = new Set(
    (
      await ctx.db
        .query("shortlist")
        .withIndex("by_workspace_time", (q) => q.eq("workspaceId", workspaceId))
        .take(MAX_ORGANIZATIONS)
    ).map((r) => String(r.organizationId)),
  );
  const items = await ctx.db
    .query("discoveryItems")
    .withIndex("by_workspace_org", (q) => q.eq("workspaceId", workspaceId))
    .take(MAX_ITEMS_SCANNED + 1);
  if (items.length > MAX_ITEMS_SCANNED) {
    fail("INVALID_INPUT", "Discovery history is too large to scan; archive older batches first.");
  }
  const surfaced = new Set<string>();
  const lastFollowUp = new Map<string, number>();
  for (const it of items) {
    const id = String(it.organizationId);
    surfaced.add(id);
    if (it.category === "follow_up") {
      lastFollowUp.set(id, Math.max(lastFollowUp.get(id) ?? 0, it.createdAt));
    }
  }

  const candidates: Candidate[] = [];
  for (const org of orgs) {
    const id = String(org._id);
    const stateRow = states.get(id) ?? null;
    const trace = research.traces.get(org.externalId) ?? {
      lastCompletedAt: null,
      lastAttemptAt: null,
      lastAttemptStatus: null,
    };
    const scored = scoreOrg(org, enrichment, research.runs.get(org.externalId), active);
    const review = effectiveState(stateRow?.state ?? null, shortlisted.has(id));
    const since = Math.max(stateRow?.changedAt ?? 0, trace.lastCompletedAt ?? 0);
    candidates.push({
      key: id,
      externalId: org.externalId,
      name: org.name,
      rosterStatus: org.rosterStatus,
      states: org.states,
      track: org.track,
      q: scored.q,
      research: trace,
      review,
      reviewChangedAt: stateRow?.changedAt ?? null,
      surfacedBefore: surfaced.has(id),
      followUpSurfaced: (lastFollowUp.get(id) ?? -1) >= since && lastFollowUp.has(id),
    });
  }
  const result = selectBatch(candidates, strategy, now);

  const snapshotIds = (Object.values(enrichment.snapshots) as (Doc<"sourceSnapshots"> | null)[])
    .filter((s): s is Doc<"sourceSnapshots"> => s !== null)
    .map((s) => s._id);
  const reviewMarks = [...states.values()].map(
    (s) => `${s.organizationId}:${s.state}:${s.changedAt}`,
  );
  for (const id of shortlisted) if (!states.has(id)) reviewMarks.push(`${id}:saved:legacy`);
  const researchMarks = [...research.traces].map(
    ([ext, t]) => `${ext}:${t.lastCompletedAt}:${t.lastAttemptStatus}`,
  );
  const selectionKey = await selectionKeyOf({
    strategy,
    policyVersion: active.policyKey,
    snapshotIds,
    reviewMarks,
    researchMarks,
  });
  return {
    result,
    selectionKey,
    snapshotIds,
    policyKey: active.policyKey,
    strategyRevision: active.revision,
  };
}

const DATASET_LABEL: Record<string, string> = {
  mssp_roster: "CMS roster",
  mssp_py2024_results: "PY2024 results",
  mssp_participants: "CMS participants",
};

/** Period labels of the snapshots a batch was built from (no database ids reach the UI). */
async function sourceLabels(ctx: QueryCtx, b: Doc<"discoveryBatches">): Promise<string[]> {
  const out: string[] = [];
  for (const id of b.snapshotIds) {
    const snap = await ctx.db.get(id);
    if (snap) {
      out.push(
        `${DATASET_LABEL[snap.datasetKey] ?? snap.datasetKey} ${snap.periodStart.slice(0, 4)}`,
      );
    }
  }
  return out;
}

const batchView = (b: Doc<"discoveryBatches">, sources: string[] = []): BatchView => ({
  id: String(b._id),
  createdAt: b.createdAt,
  strategy: b.strategy as Strategy,
  strategyVersion: b.strategyVersion,
  policyVersion: b.policyVersion,
  requested: b.requested,
  resultCount: b.resultCount,
  allocation: b.allocation,
  filled: b.filled,
  redistributed: b.redistributed,
  eligible: b.eligible,
  matchingStrategy: b.matchingStrategy,
  notes: b.notes,
  sources,
});

function parseStrategy(raw: unknown): Strategy {
  const checked = validateStrategy(raw);
  if (!checked.ok) fail("INVALID_INPUT", checked.errors.join(" "));
  return checked.strategy;
}

/**
 * Generates a discovery batch. Deterministic and model-free.
 *
 * Idempotency, two separate keys:
 *  - requestKey: a retried or double-clicked request returns the batch it already created.
 *  - selectionKey: hash of strategy, policy, source snapshots, review decisions and research state.
 *    If the latest batch has the same selectionKey nothing relevant has changed, so that batch is
 *    returned instead of a duplicate. Any review decision or research completion changes the key, and
 *    the next batch then advances to accounts that were not surfaced before.
 */
export const run = mutation({
  args: { workspaceId: v.id("workspaces"), strategy: strategyValidator, requestKey: v.string() },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    if (args.requestKey.length < 8 || args.requestKey.length > 100) {
      fail("INVALID_INPUT", "requestKey must be 8-100 characters.");
    }
    const strategy = parseStrategy(args.strategy);
    const sameRequest = await ctx.db
      .query("discoveryBatches")
      .withIndex("by_workspace_request", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("requestKey", args.requestKey),
      )
      .first();
    if (sameRequest) return { batchId: sameRequest._id, outcome: "same_request" as const };

    const now = Date.now();
    const computed = await computeSelection(ctx, args.workspaceId, strategy, now);
    const latest = await ctx.db
      .query("discoveryBatches")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .first();
    if (latest && latest.selectionKey === computed.selectionKey) {
      return { batchId: latest._id, outcome: "unchanged" as const };
    }
    const metrics = await ctx.meta.getTransactionMetrics();
    const { result } = computed;
    const batchId = await ctx.db.insert("discoveryBatches", {
      workspaceId: args.workspaceId,
      createdBy: identity.tokenIdentifier,
      createdAt: now,
      requestKey: args.requestKey,
      selectionKey: computed.selectionKey,
      strategyVersion: STRATEGY_VERSION,
      strategy,
      policyVersion: computed.policyKey,
      strategyRevision: computed.strategyRevision,
      snapshotIds: computed.snapshotIds,
      requested: result.requested,
      resultCount: result.items.length,
      allocation: result.allocation,
      filled: result.filled,
      redistributed: result.redistributed,
      eligible: result.eligible,
      matchingStrategy: result.matchingStrategy,
      notes: result.notes,
      usage: {
        documentsRead: metrics.documentsRead.used,
        bytesRead: metrics.bytesRead.used,
        databaseQueries: metrics.databaseQueries.used,
      },
    });
    for (const item of result.items) {
      await ctx.db.insert("discoveryItems", {
        workspaceId: args.workspaceId,
        batchId,
        organizationId: item.key as Id<"organizations">,
        externalId: item.externalId,
        rank: item.rank,
        category: item.category,
        rationale: item.rationale,
        unknowns: item.unknowns,
        snapshot: item.snapshot,
        createdAt: now,
      });
    }
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "discovery.run",
      String(batchId),
      `${result.items.length} of ${result.requested}`,
    );
    return { batchId, outcome: "created" as const };
  },
});

/**
 * Read-only: what a batch would contain right now, with the transaction's read footprint. Used to
 * check selection against real data without writing anything. Internal: not callable from a browser.
 */
export const dryRun = internalQuery({
  args: { workspaceId: v.id("workspaces"), strategy: strategyValidator },
  handler: async (ctx, args) => {
    const { result, selectionKey } = await computeSelection(
      ctx,
      args.workspaceId,
      parseStrategy(args.strategy),
      Date.now(),
    );
    const m = await ctx.meta.getTransactionMetrics();
    return {
      selectionKey,
      ...result,
      usage: { documentsRead: m.documentsRead.used, bytesRead: m.bytesRead.used },
    };
  },
});

async function rowsFor(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  enrichment: EnrichmentSet,
  research: Awaited<ReturnType<typeof loadResearchState>>,
  candidates: {
    org: Doc<"organizations">;
    item: Doc<"discoveryItems"> | null;
    batch: Doc<"discoveryBatches"> | null;
  }[],
  now: number,
): Promise<DiscoveryRowView[]> {
  const active = await loadActiveStrategy(ctx, workspaceId);
  const shortlistIds = new Set(
    (
      await ctx.db
        .query("shortlist")
        .withIndex("by_workspace_time", (q) => q.eq("workspaceId", workspaceId))
        .take(MAX_ORGANIZATIONS)
    ).map((r) => String(r.organizationId)),
  );
  const rows: DiscoveryRowView[] = [];
  for (const { org, item, batch } of candidates) {
    const stateRow = await ctx.db
      .query("accountStates")
      .withIndex("by_workspace_org", (q) =>
        q.eq("workspaceId", workspaceId).eq("organizationId", org._id),
      )
      .unique();
    const scored = scoreOrg(org, enrichment, research.runs.get(org.externalId), active);
    const freshness: Freshness = researchFreshness(
      research.traces.get(org.externalId) ?? {
        lastCompletedAt: null,
        lastAttemptAt: null,
        lastAttemptStatus: null,
      },
      now,
    );
    rows.push({
      key: String(org._id),
      externalId: org.externalId,
      name: org.name,
      states: org.states,
      track: org.track,
      review: {
        state: effectiveState(stateRow?.state ?? null, shortlistIds.has(String(org._id))),
        changedAt: stateRow?.changedAt ?? null,
        reasonCode: stateRow?.reasonCode ?? null,
      },
      item:
        item && batch
          ? {
              batchId: String(batch._id),
              batchAt: batch.createdAt,
              rank: item.rank,
              category: item.category,
              rationale: item.rationale,
              unknowns: item.unknowns,
              snapshot: item.snapshot as NonNullable<DiscoveryRowView["item"]>["snapshot"],
            }
          : null,
      current: {
        observedFit: scored.q.observedFit,
        coverage: scored.q.coverage,
        research: scored.research,
        freshness,
        nAb: scored.q.scale.nAb,
        earnedSharedSavings:
          scored.q.financial === "earned_payments" ? scored.q.earnSaveLoss : null,
      },
    });
  }
  return rows;
}

/**
 * The inbox: accounts from the most recent batches (latest item per organization) plus accounts
 * that were saved, escalated or dismissed outside a batch. Bounded: at most BATCHES_SHOWN batches,
 * MAX_INBOX_ROWS rows, one enrichment read, each organization scored once.
 */
export const inbox = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<InboxView> => {
    await requireMember(ctx, args.workspaceId);
    const batches = await ctx.db
      .query("discoveryBatches")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(BATCHES_SHOWN);
    const wanted = new Map<
      string,
      {
        org: Doc<"organizations">;
        item: Doc<"discoveryItems"> | null;
        batch: Doc<"discoveryBatches"> | null;
      }
    >();
    for (const batch of batches) {
      const items = await ctx.db
        .query("discoveryItems")
        .withIndex("by_batch_rank", (q) => q.eq("batchId", batch._id))
        .take(50);
      for (const item of items) {
        const id = String(item.organizationId);
        if (wanted.has(id)) continue; // newest batch wins
        const org = await ctx.db.get(item.organizationId);
        if (org && org.workspaceId === args.workspaceId) wanted.set(id, { org, item, batch });
      }
    }
    const extra = [
      ...(await ctx.db
        .query("accountStates")
        .withIndex("by_workspace_state", (q) => q.eq("workspaceId", args.workspaceId))
        .take(MAX_INBOX_ROWS)),
    ].map((s) => s.organizationId);
    const legacy = (
      await ctx.db
        .query("shortlist")
        .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
        .take(MAX_INBOX_ROWS)
    ).map((r) => r.organizationId);
    for (const orgId of [...extra, ...legacy]) {
      if (wanted.has(String(orgId))) continue;
      const org = await ctx.db.get(orgId);
      if (org && org.workspaceId === args.workspaceId) {
        wanted.set(String(orgId), { org, item: null, batch: null });
      }
    }
    const all = [...wanted.values()];
    const truncated = all.length > MAX_INBOX_ROWS;
    const enrichment = await loadEnrichment(ctx, args.workspaceId);
    const research = await loadResearchState(ctx, args.workspaceId);
    const rows = await rowsFor(
      ctx,
      args.workspaceId,
      enrichment,
      research,
      all.slice(0, MAX_INBOX_ROWS),
      Date.now(),
    );
    const counts: Record<ReviewState, number> = { new: 0, escalated: 0, saved: 0, dismissed: 0 };
    for (const r of rows) counts[r.review.state] += 1;
    return {
      counts,
      rows,
      latestBatch: batches[0] ? batchView(batches[0], await sourceLabels(ctx, batches[0])) : null,
      batches: batches.map((b) => batchView(b)),
      truncated,
    };
  },
});

/** One historical batch with its selection snapshot beside each account's CURRENT state. */
export const batchDetail = query({
  args: { workspaceId: v.id("workspaces"), batchId: v.id("discoveryBatches") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
    const items = await ctx.db
      .query("discoveryItems")
      .withIndex("by_batch_rank", (q) => q.eq("batchId", batch._id))
      .take(50);
    const enrichment = await loadEnrichment(ctx, args.workspaceId);
    const research = await loadResearchState(ctx, args.workspaceId);
    const wanted = [];
    for (const item of items) {
      const org = await ctx.db.get(item.organizationId);
      if (org && org.workspaceId === args.workspaceId) wanted.push({ org, item, batch });
    }
    return {
      batch: batchView(batch, await sourceLabels(ctx, batch)),
      rows: await rowsFor(ctx, args.workspaceId, enrichment, research, wanted, Date.now()),
    };
  },
});

export const review = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    decision: v.union(
      v.literal("escalated"),
      v.literal("saved"),
      v.literal("dismissed"),
      v.literal("reopened"),
    ),
    reasonCode: v.optional(v.string()),
    note: v.optional(v.string()),
    batchId: v.optional(v.id("discoveryBatches")),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    if (args.reasonCode !== undefined && !isDismissReason(args.reasonCode)) {
      fail("INVALID_INPUT", "Unknown reason.");
    }
    return applyDecision(ctx, { ...args, actor: identity.tokenIdentifier });
  },
});

/** Decision history of one organization, newest first. Bounded. */
export const history = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
    const rows = await ctx.db
      .query("accountReviews")
      .withIndex("by_workspace_org_time", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("organizationId", args.organizationId),
      )
      .order("desc")
      .take(20);
    return rows.map((r) => ({
      decision: r.decision,
      reasonCode: r.reasonCode ?? null,
      note: r.note ?? null,
      at: r.at,
      policyVersion: r.policyVersion,
    }));
  },
});
