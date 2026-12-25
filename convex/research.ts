import { start } from "@convex-dev/workflow";
import { v } from "convex/values";
import { RESEARCH_FRESH_DAYS, type ResearchTrace } from "../domain/discovery/freshness";
import { participantNamesOf, qualify, rosterFactsOf } from "../domain/qualification/assemble";
import { checkKey, makeAssessor } from "../domain/research/assess";
import type { AttributionSubject } from "../domain/research/attribution";
import { restrictionsOf } from "../domain/research/availability";
import {
  AI_MODEL,
  type BudgetState,
  canReserve,
  HARD_BUDGET_LIMIT_MICROS,
  MAX_REAL_RESEARCH_RUNS,
  RESEARCH_RESERVE_MICROS,
} from "../domain/research/budget";
import { assessFindings, evidenceFrom, type FindingAssessment } from "../domain/research/evidence";
import type { ResearchSubject } from "../domain/research/prompt";
import type { ResearchEvidence, ResearchResult } from "../domain/research/types";
import type { VerificationOutcome } from "../domain/research/verification";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { loadEnrichment } from "./enrichmentRead";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { currentEvaluationDate } from "./lib/evaluation";

const checkRowValidator = v.object({
  findingId: v.string(),
  url: v.string(),
  outcome: v.union(
    v.literal("verified"),
    v.literal("excerpt_not_found"),
    v.literal("page_not_retrieved"),
    v.literal("unsupported_format"),
    v.literal("not_checked"),
  ),
});

const usageValidator = v.object({
  inputTokens: v.number(),
  outputTokens: v.number(),
  cacheReadTokens: v.number(),
  cacheWriteTokens: v.number(),
  searches: v.number(),
  fetches: v.number(),
});

async function budgetDoc(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
): Promise<Doc<"aiBudget">> {
  const existing = await ctx.db
    .query("aiBudget")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .unique();
  if (existing) return existing;
  const id = await ctx.db.insert("aiBudget", {
    workspaceId,
    limitMicros: HARD_BUDGET_LIMIT_MICROS,
    spentMicros: 0,
    reservedMicros: 0,
    realRunsStarted: 0,
    realRunsLimit: MAX_REAL_RESEARCH_RUNS,
    updatedAt: Date.now(),
  });
  return (await ctx.db.get(id)) as Doc<"aiBudget">;
}

const stateOf = (b: Doc<"aiBudget">): BudgetState => ({
  limitMicros: Math.min(b.limitMicros, HARD_BUDGET_LIMIT_MICROS),
  spentMicros: b.spentMicros,
  reservedMicros: b.reservedMicros,
  realRunsStarted: b.realRunsStarted,
  realRunsLimit: Math.min(b.realRunsLimit, MAX_REAL_RESEARCH_RUNS),
});

/**
 * Keeps researchSummaries (latest completed run and latest attempt per organization) in step with
 * researchRuns. Called from every mutation that inserts or settles a run. It only ever moves
 * forward in time, so replays and out-of-order calls are harmless.
 */
export async function noteRunSummary(ctx: MutationCtx, runId: Id<"researchRuns">): Promise<void> {
  const run = await ctx.db.get(runId);
  if (!run) return;
  const existing = await ctx.db
    .query("researchSummaries")
    .withIndex("by_workspace_external", (q) =>
      q.eq("workspaceId", run.workspaceId).eq("externalId", run.externalId),
    )
    .unique();
  const doneAt =
    run.status === "completed" && run.result ? (run.completedAt ?? run.startedAt) : null;
  if (!existing) {
    await ctx.db.insert("researchSummaries", {
      workspaceId: run.workspaceId,
      organizationId: run.organizationId,
      externalId: run.externalId,
      ...(doneAt !== null ? { completedRunId: run._id, completedAt: doneAt } : {}),
      attemptRunId: run._id,
      attemptAt: run.startedAt,
      attemptStatus: run.status,
    });
    return;
  }
  const patch: Partial<Doc<"researchSummaries">> = {};
  if (doneAt !== null && (existing.completedAt === undefined || doneAt >= existing.completedAt)) {
    patch.completedRunId = run._id;
    patch.completedAt = doneAt;
  }
  if (run.startedAt >= existing.attemptAt) {
    patch.attemptRunId = run._id;
    patch.attemptAt = run.startedAt;
    patch.attemptStatus = run.status;
  }
  if (Object.keys(patch).length > 0) await ctx.db.patch(existing._id, patch);
}

export type RefusalCode =
  | "not_active"
  | "run_in_progress"
  | "recently_researched"
  | "run_allowance_exhausted"
  | "budget_exhausted";

/**
 * Admission + reservation, atomic in one mutation. A run starts only if the worst case it can cost
 * still fits under the cap AND fewer than the allowed number of real runs have started. One run at a
 * time per workspace (no bulk research). Returns a refusal instead of starting anything paid.
 */
export async function beginRun(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    organizationId: Id<"organizations">;
    actor: string;
    /** True only when a person explicitly asks to repeat research that is still recent. */
    refresh?: boolean;
  },
): Promise<
  { ok: true; runId: Id<"researchRuns"> } | { ok: false; code: RefusalCode; reason: string }
> {
  const org = await ctx.db.get(args.organizationId);
  if (!org || org.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
  if (org.rosterStatus !== "active") {
    return {
      ok: false,
      code: "not_active",
      reason: "Research is limited to organizations active on the current CMS roster.",
    };
  }
  const recent = await ctx.db
    .query("researchRuns")
    .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
    .order("desc")
    .take(20);
  if (recent.some((r) => r.status === "running")) {
    return {
      ok: false,
      code: "run_in_progress",
      reason: "Another research run is in progress. Runs are one at a time.",
    };
  }
  // Repeated clicks, retries and a second entry point must not buy the same research twice: refuse
  // when this organization's latest completed run is still recent, unless the caller says refresh.
  const known = await ctx.db
    .query("researchSummaries")
    .withIndex("by_workspace_external", (q) =>
      q.eq("workspaceId", args.workspaceId).eq("externalId", org.externalId),
    )
    .unique();
  // Runs that predate the summary table have no summary row; their latest completed run is read from
  // the organization's own newest runs (the same fallback loadOrgContext uses), so the duplicate guard
  // holds without a backfill.
  let lastCompletedAt = known?.completedAt;
  if (!known) {
    const own = await ctx.db
      .query("researchRuns")
      .withIndex("by_org_time", (q) => q.eq("organizationId", org._id))
      .order("desc")
      .take(8);
    const done = own.find((r) => r.status === "completed" && r.result);
    lastCompletedAt = done ? (done.completedAt ?? done.startedAt) : undefined;
  }
  if (
    !args.refresh &&
    lastCompletedAt !== undefined &&
    Date.now() - lastCompletedAt <= RESEARCH_FRESH_DAYS * 24 * 3600 * 1000
  ) {
    return {
      ok: false,
      code: "recently_researched",
      reason: `This organization was researched within the last ${RESEARCH_FRESH_DAYS} days. Choose refresh to run it again.`,
    };
  }
  const budget = await budgetDoc(ctx, args.workspaceId);
  const decision = canReserve(stateOf(budget), RESEARCH_RESERVE_MICROS, true);
  if (!decision.ok) {
    await audit(
      ctx,
      args.workspaceId,
      args.actor,
      "research.refused",
      org.externalId,
      decision.reason,
    );
    return {
      ok: false,
      code:
        decision.reason === "run_limit_reached" ? "run_allowance_exhausted" : "budget_exhausted",
      reason:
        decision.reason === "run_limit_reached"
          ? `The research run allowance (${budget.realRunsLimit}) has been reached.`
          : "The remaining dollar budget cannot safely cover another run.",
    };
  }
  const now = Date.now();
  await ctx.db.patch(budget._id, {
    reservedMicros: budget.reservedMicros + RESEARCH_RESERVE_MICROS,
    realRunsStarted: budget.realRunsStarted + 1,
    updatedAt: now,
  });
  const runId = await ctx.db.insert("researchRuns", {
    workspaceId: args.workspaceId,
    organizationId: args.organizationId,
    externalId: org.externalId,
    status: "running",
    mode: "live",
    model: AI_MODEL,
    createdBy: args.actor,
    reservedMicros: RESEARCH_RESERVE_MICROS,
    costMicros: 0,
    startedAt: now,
  });
  await ctx.db.insert("aiUsageEvents", {
    workspaceId: args.workspaceId,
    runId,
    kind: "reserve",
    micros: RESEARCH_RESERVE_MICROS,
    at: now,
  });
  const workflowId = await start(
    ctx,
    internal.researchWorkflow.researchOrganization,
    { runId },
    { onComplete: internal.research.onWorkflowComplete, context: { runId } },
  );
  await ctx.db.patch(runId, { workflowId: String(workflowId) });
  await noteRunSummary(ctx, runId);
  await audit(ctx, args.workspaceId, args.actor, "research.started", org.externalId, String(runId));
  return { ok: true, runId };
}

/** Admin/analyst only. Browsers can only name an organization; limits and model are server config. */
export const startResearch = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    refresh: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin", "analyst"]);
    return beginRun(ctx, { ...args, actor: identity.tokenIdentifier });
  },
});

/** Operator path for scripted live runs:  bunx convex run research:operatorStart '{...}' */
export const operatorStart = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    externalId: v.string(),
    refresh: v.optional(v.boolean()),
  },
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
    return beginRun(ctx, {
      workspaceId: args.workspaceId,
      organizationId: org._id,
      actor: "operator",
      ...(args.refresh ? { refresh: true } : {}),
    });
  },
});

/** Everything the research action needs; no secrets. Built from the same data the UI shows. */
export const loadSubject = internalQuery({
  args: { runId: v.id("researchRuns") },
  handler: async (ctx, args): Promise<(ResearchSubject & { status: string }) | null> => {
    const run = await ctx.db.get(args.runId);
    if (!run) return null;
    const org = await ctx.db.get(run.organizationId);
    if (!org) return null;
    const enrichment = await loadEnrichment(ctx, run.workspaceId);
    const participantCells = enrichment.participants.get(org.externalId) ?? null;
    const q = qualify({
      externalId: org.externalId,
      roster: rosterFactsOf(
        org.rosterStatus,
        org.track,
        org.aip,
        org.pss,
        enrichment.roster.get(org.externalId) ?? null,
      ),
      py2024Cells: enrichment.py2024.get(org.externalId) ?? null,
      participantCells,
      asOf: currentEvaluationDate(),
    });
    return {
      status: run.status,
      externalId: org.externalId,
      name: org.name,
      states: org.states,
      track: org.track,
      participantNames: participantNamesOf(participantCells),
      knownFacts: q.dimensions
        .filter((d) => d.tier !== null)
        .map((d) => `${d.label}: ${d.rationale}`),
      unknownDimensions: q.dimensions
        .filter(
          (d) =>
            (d.tier === null && ["need", "readiness", "timing"].includes(d.key)) ||
            (d.key === "financial" && d.status !== "strong"),
        )
        .map((d) => d.label),
      today: new Date().toISOString().slice(0, 10),
    };
  },
});

/** Settles the reservation with actual usage. Idempotent: a settled run is never settled twice. */
export const finalizeRun = internalMutation({
  args: {
    runId: v.id("researchRuns"),
    status: v.union(v.literal("completed"), v.literal("inconclusive"), v.literal("failed")),
    result: v.optional(v.any()),
    error: v.optional(v.string()),
    usage: v.optional(usageValidator),
    costMicros: v.number(),
    checks: v.optional(v.array(checkRowValidator)),
  },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || run.status !== "running") return { settled: false };
    for (const c of args.checks ?? []) {
      await ctx.db.insert("evidenceChecks", {
        workspaceId: run.workspaceId,
        runId: run._id,
        findingId: c.findingId,
        url: c.url,
        outcome: c.outcome,
        method: "run_time",
        checkedAt: Date.now(),
      });
    }
    const budget = await budgetDoc(ctx, run.workspaceId);
    const now = Date.now();
    await ctx.db.patch(budget._id, {
      reservedMicros: Math.max(0, budget.reservedMicros - run.reservedMicros),
      spentMicros: budget.spentMicros + args.costMicros,
      updatedAt: now,
    });
    await ctx.db.insert("aiUsageEvents", {
      workspaceId: run.workspaceId,
      runId: run._id,
      kind: "settle",
      micros: args.costMicros,
      ...(args.usage ? { usage: args.usage } : {}),
      at: now,
    });
    await ctx.db.patch(run._id, {
      status: args.status,
      costMicros: args.costMicros,
      ...(args.usage ? { usage: args.usage } : {}),
      ...(args.result === undefined ? {} : { result: args.result }),
      ...(args.error ? { error: args.error } : {}),
      completedAt: now,
    });
    await noteRunSummary(ctx, run._id);
    await audit(
      ctx,
      run.workspaceId,
      run.createdBy,
      `research.${args.status}`,
      run.externalId,
      String(run._id),
    );
    return { settled: true };
  },
});

/**
 * Safety net: if the workflow ends while the run is still "running" (action crashed, platform
 * failure), settle conservatively at the full reservation. Money is never silently under-counted.
 */
export const onWorkflowComplete = internalMutation({
  args: { workflowId: v.any(), result: v.any(), context: v.any() },
  handler: async (ctx, args) => {
    const runId = (args.context as { runId: Id<"researchRuns"> }).runId;
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "running") return;
    const budget = await budgetDoc(ctx, run.workspaceId);
    const now = Date.now();
    await ctx.db.patch(budget._id, {
      reservedMicros: Math.max(0, budget.reservedMicros - run.reservedMicros),
      spentMicros: budget.spentMicros + run.reservedMicros,
      updatedAt: now,
    });
    await ctx.db.insert("aiUsageEvents", {
      workspaceId: run.workspaceId,
      runId,
      kind: "settle",
      micros: run.reservedMicros,
      note: "workflow ended without settling; charged full reservation",
      at: now,
    });
    await ctx.db.patch(runId, {
      status: "failed",
      costMicros: run.reservedMicros,
      error: "workflow_ended_unexpectedly",
      completedAt: now,
    });
    await noteRunSummary(ctx, runId);
  },
});

export type ResearchRunData = {
  runId: string;
  completedAt: string;
  result: ResearchResult;
  checks: Map<string, VerificationOutcome>;
};

/** Hard bound on summary rows read: one per researched organization, and research is capped per workspace. */
const MAX_SUMMARIES = 1_000;

export type ResearchState = {
  runs: Map<string, ResearchRunData>;
  traces: Map<string, ResearchTrace>;
};

/**
 * Latest completed run (with verification outcomes) and latest attempt per organization.
 *
 * Reads the per-organization summaries with one indexed query, so an organization researched long
 * ago keeps its research however many runs the workspace has made since. The previous
 * implementation scanned only the newest 60 runs workspace-wide and silently dropped older
 * organizations. The newest-60 scan remains as a compatibility path for workspaces whose summaries
 * have not been backfilled (research:backfillSummaries); it only fills organizations that have no
 * summary row.
 */
export async function loadResearchState(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
): Promise<ResearchState> {
  const runs = new Map<string, ResearchRunData>();
  const traces = new Map<string, ResearchTrace>();
  const rows = await ctx.db
    .query("researchSummaries")
    .withIndex("by_workspace_external", (q) => q.eq("workspaceId", workspaceId))
    .take(MAX_SUMMARIES);
  for (const row of rows) {
    traces.set(row.externalId, {
      lastCompletedAt: row.completedAt ?? null,
      lastAttemptAt: row.attemptAt,
      lastAttemptStatus: row.attemptStatus,
    });
    const run = row.completedRunId ? await ctx.db.get(row.completedRunId) : null;
    if (run && run.status === "completed" && run.result) {
      runs.set(row.externalId, await runData(ctx, run));
    }
  }
  const recent = await ctx.db
    .query("researchRuns")
    .withIndex("by_workspace_time", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .take(60);
  const seenAttempt = new Set<string>();
  for (const run of recent) {
    if (rows.some((r) => r.externalId === run.externalId)) continue;
    const first = !seenAttempt.has(run.externalId);
    seenAttempt.add(run.externalId);
    const trace = traces.get(run.externalId) ?? {
      lastCompletedAt: null,
      lastAttemptAt: null,
      lastAttemptStatus: null,
    };
    if (first) {
      trace.lastAttemptAt = run.startedAt;
      trace.lastAttemptStatus = run.status;
    }
    if (run.status === "completed" && run.result && !runs.has(run.externalId)) {
      trace.lastCompletedAt = run.completedAt ?? run.startedAt;
      runs.set(run.externalId, await runData(ctx, run));
    }
    traces.set(run.externalId, trace);
  }
  return { runs, traces };
}

/** Latest completed run per organization with its verification outcomes. */
export async function loadResearchRuns(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
): Promise<Map<string, ResearchRunData>> {
  return (await loadResearchState(ctx, workspaceId)).runs;
}

/**
 * Operator: derives researchSummaries from existing researchRuns (additive, idempotent). Needed once
 * per workspace that already has runs; new runs maintain their own summary. Pages through the runs.
 */
export const backfillSummaries = internalMutation({
  args: { workspaceId: v.id("workspaces"), cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("researchRuns")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .order("asc")
      .paginate({ numItems: 50, cursor: args.cursor ?? null });
    for (const run of page.page) await noteRunSummary(ctx, run._id);
    return { processed: page.page.length, isDone: page.isDone, cursor: page.continueCursor };
  },
});

export async function runData(ctx: QueryCtx, run: Doc<"researchRuns">): Promise<ResearchRunData> {
  const rows = await ctx.db
    .query("evidenceChecks")
    .withIndex("by_run", (q) => q.eq("runId", run._id))
    .take(500);
  const checks = new Map<string, VerificationOutcome>();
  // Later rows win (a refetch recorded after the run supersedes "not checked", never deletes).
  for (const r of rows.sort((a, b) => a.checkedAt - b.checkedAt))
    checks.set(checkKey(r.findingId, r.url), r.outcome);
  return {
    runId: String(run._id),
    completedAt: new Date(run.completedAt ?? run.startedAt).toISOString(),
    result: run.result as ResearchResult,
    checks,
  };
}

/** The eligible evidence that scoring sees for one organization. */
export function evidenceForRun(
  data: ResearchRunData,
  subject: AttributionSubject,
): ResearchEvidence {
  return evidenceFrom(
    data.runId,
    data.completedAt,
    data.result,
    makeAssessor(subject, data.checks),
  );
}

/** Operator-only: records verification outcomes (e.g. from scripts/verify-research.ts) for an organization's latest completed run. */
export const recordChecks = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    externalId: v.string(),
    checkedAt: v.number(),
    rows: v.array(checkRowValidator),
  },
  handler: async (ctx, args) => {
    const summary = await ctx.db
      .query("researchSummaries")
      .withIndex("by_workspace_external", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("externalId", args.externalId),
      )
      .unique();
    const run =
      (summary?.completedRunId ? await ctx.db.get(summary.completedRunId) : null) ??
      (
        await ctx.db
          .query("researchRuns")
          .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
          .order("desc")
          .take(60)
      ).find((r) => r.externalId === args.externalId && r.status === "completed");
    if (!run) fail("NOT_FOUND", "No completed run for that organization.");
    for (const r of args.rows) {
      await ctx.db.insert("evidenceChecks", {
        workspaceId: args.workspaceId,
        runId: run._id,
        ...r,
        method: "refetch",
        checkedAt: args.checkedAt,
      });
    }
    return { recorded: args.rows.length };
  },
});

export type RunView = {
  id: Id<"researchRuns">;
  status: Doc<"researchRuns">["status"];
  mode: "live" | "recorded";
  model: string;
  startedAt: number;
  completedAt: number | null;
  costMicros: number;
  error: string | null;
  usage: unknown;
  result: ResearchResult | null;
  assessments: Record<string, FindingAssessment> | null;
};

/**
 * Owner-run, internal only (never reachable from a browser): raises the stored run limit, clamped to
 * the code constant MAX_REAL_RESEARCH_RUNS. It never changes spend, reservations, runs started or the
 * dollar limit, and it cannot lower an existing limit.
 */
export const setRunLimit = internalMutation({
  args: { workspaceId: v.id("workspaces"), limit: v.number() },
  handler: async (ctx, args) => {
    const b = await budgetDoc(ctx, args.workspaceId);
    const next = Math.min(Math.floor(args.limit), MAX_REAL_RESEARCH_RUNS);
    if (next <= b.realRunsLimit) return { changed: false, realRunsLimit: b.realRunsLimit };
    await ctx.db.patch(b._id, { realRunsLimit: next, updatedAt: Date.now() });
    return { changed: true, realRunsLimit: next };
  },
});

export const budgetStatus = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const b = await ctx.db
      .query("aiBudget")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    const s: BudgetState = b
      ? stateOf(b)
      : {
          limitMicros: HARD_BUDGET_LIMIT_MICROS,
          spentMicros: 0,
          reservedMicros: 0,
          realRunsStarted: 0,
          realRunsLimit: MAX_REAL_RESEARCH_RUNS,
        };
    const decision = canReserve(s, RESEARCH_RESERVE_MICROS, true);
    const recent = await ctx.db
      .query("researchRuns")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(20);
    const runInProgress = recent.some((r) => r.status === "running");
    return {
      ...s,
      restrictions: restrictionsOf(s, RESEARCH_RESERVE_MICROS, runInProgress),
      remainingMicros: Math.max(0, s.limitMicros - s.spentMicros - s.reservedMicros),
      reservePerRunMicros: RESEARCH_RESERVE_MICROS,
      canStart: decision.ok && !runInProgress,
      blockedReason: decision.ok ? null : decision.reason,
      model: AI_MODEL,
    };
  },
});

export const listForOrganization = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args): Promise<RunView[]> => {
    await requireMember(ctx, args.workspaceId);
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
    const runs = await ctx.db
      .query("researchRuns")
      .withIndex("by_org_time", (q) => q.eq("organizationId", args.organizationId))
      .order("desc")
      .take(5);
    const enrichment = await loadEnrichment(ctx, args.workspaceId);
    const names = participantNamesOf(enrichment.participants.get(org.externalId) ?? null);
    return Promise.all(
      runs.map(async (r) => {
        const result = (r.result as ResearchResult | undefined) ?? null;
        const data = result ? await runData(ctx, r) : null;
        return {
          id: r._id,
          status: r.status,
          mode: r.mode,
          model: r.model,
          startedAt: r.startedAt,
          completedAt: r.completedAt ?? null,
          costMicros: r.costMicros,
          error: r.error ?? null,
          usage: r.usage ?? null,
          result,
          assessments:
            result && data
              ? assessFindings(
                  result,
                  makeAssessor(
                    { externalId: org.externalId, name: org.name, participantNames: names },
                    data.checks,
                  ),
                )
              : null,
        };
      }),
    );
  },
});
