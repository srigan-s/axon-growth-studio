import { v } from "convex/values";
import {
  AI_MODEL,
  canReserve,
  costMicros,
  DEFAULT_BUDGET_MICROS,
  DEFAULT_MODEL_RUNS,
  EXTRACTION_RESERVE_MICROS,
} from "../domain/budget";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { fail } from "./lib/errors";

const EXPIRY_MS = 15 * 60 * 1000;

export const readBudget = async (ctx: QueryCtx, workspaceId: Id<"workspaces">) =>
  (await ctx.db
    .query("aiBudget")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .unique()) ?? {
    limitMicros: DEFAULT_BUDGET_MICROS,
    spentMicros: 0,
    reservedMicros: 0,
    realRunsStarted: 0,
    realRunsLimit: DEFAULT_MODEL_RUNS,
  };

export async function budgetRow(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
): Promise<Doc<"aiBudget">> {
  const b = await readBudget(ctx, workspaceId);
  if ("_id" in b) return b;
  const id = await ctx.db.insert("aiBudget", { ...b, workspaceId, updatedAt: Date.now() });
  return (await ctx.db.get(id)) as Doc<"aiBudget">;
}

/** Counts a model-assisted run against the run limit before any work starts. */
export async function admitModelRun(ctx: MutationCtx, workspaceId: Id<"workspaces">) {
  if (!process.env.ANTHROPIC_API_KEY)
    fail("CONFLICT", "Model-assisted extraction needs ANTHROPIC_API_KEY on the Convex deployment.");
  const row = await budgetRow(ctx, workspaceId);
  const ok = canReserve(row, EXTRACTION_RESERVE_MICROS, true);
  if (!ok.ok)
    fail(
      "CONFLICT",
      ok.reason === "run_limit_reached"
        ? "The limit on model-assisted runs has been reached."
        : "The AI budget is used up.",
    );
  await ctx.db.patch(row._id, {
    realRunsStarted: row.realRunsStarted + 1,
    updatedAt: Date.now(),
  });
}

/** Holds the worst-case cost before the paid call. Null means the budget can't cover it. */
export const reserve = internalMutation({
  args: { agentRunId: v.id("agentRuns") },
  handler: async (ctx, { agentRunId }): Promise<Id<"aiUsageEvents"> | null> => {
    const run = await ctx.db.get(agentRunId);
    if (!run) return null;
    const row = await budgetRow(ctx, run.workspaceId);
    if (!canReserve(row, EXTRACTION_RESERVE_MICROS, false).ok) return null;
    await ctx.db.patch(row._id, {
      reservedMicros: row.reservedMicros + EXTRACTION_RESERVE_MICROS,
      updatedAt: Date.now(),
    });
    const usageId = await ctx.db.insert("aiUsageEvents", {
      workspaceId: run.workspaceId,
      agentRunId,
      model: AI_MODEL,
      status: "reserved",
      reservedMicros: EXTRACTION_RESERVE_MICROS,
      costMicros: 0,
      inputTokens: 0,
      outputTokens: 0,
      at: Date.now(),
    });
    await ctx.scheduler.runAfter(EXPIRY_MS, internal.budget.settle, { usageId, usage: null });
    return usageId;
  },
});

const usageArg = v.object({
  inputTokens: v.number(),
  outputTokens: v.number(),
  cacheReadTokens: v.number(),
  cacheWriteTokens: v.number(),
});

/**
 * Replaces the hold with the reported cost. With no usage report the outcome is unknown, so the full
 * hold is charged. Settling twice does nothing.
 */
export const settle = internalMutation({
  args: { usageId: v.id("aiUsageEvents"), usage: v.union(usageArg, v.null()) },
  handler: async (ctx, { usageId, usage }) => {
    const e = await ctx.db.get(usageId);
    if (e?.status !== "reserved") return;
    const cost = usage ? costMicros(usage) : e.reservedMicros;
    const row = await budgetRow(ctx, e.workspaceId);
    await ctx.db.patch(row._id, {
      reservedMicros: Math.max(0, row.reservedMicros - e.reservedMicros),
      spentMicros: row.spentMicros + cost,
      updatedAt: Date.now(),
    });
    await ctx.db.patch(usageId, {
      status: usage ? "settled" : "failed",
      costMicros: cost,
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
    });
    const agent = e.agentRunId ? await ctx.db.get(e.agentRunId) : null;
    if (!agent) return;
    await ctx.db.patch(agent._id, {
      model: e.model,
      costMicros: agent.costMicros + cost,
      inputTokens: agent.inputTokens + (usage?.inputTokens ?? 0),
      outputTokens: agent.outputTokens + (usage?.outputTokens ?? 0),
    });
    const run = await ctx.db.get(agent.runId);
    if (run) await ctx.db.patch(run._id, { costMicros: run.costMicros + cost });
  },
});
