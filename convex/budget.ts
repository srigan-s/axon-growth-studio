import { v } from "convex/values";
import {
  AI_MODEL,
  type BudgetState,
  canReserve,
  costMicros,
  DEFAULT_BUDGET_MICROS,
  DEFAULT_MODEL_RUNS,
  RESEARCH_MODEL,
  RUN_RESERVE_MICROS,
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

/** Which limit stops another run with a paid model, or null. */
export function aiLimit(state: BudgetState): string | null {
  const ok = canReserve(state, RUN_RESERVE_MICROS, true);
  if (ok.ok) return null;
  return ok.reason === "run_limit_reached"
    ? "The limit on AI runs has been reached"
    : "The AI budget is used up";
}

/** Counts a run with a paid model against the run limit before any work starts. */
export async function admitModelRun(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  key: "OPENAI_API_KEY" | "ANTHROPIC_API_KEY",
) {
  if (!process.env[key]) fail("CONFLICT", `This needs ${key} on the Convex deployment.`);
  const row = await budgetRow(ctx, workspaceId);
  const limit = aiLimit(row);
  if (limit) fail("CONFLICT", `${limit}.`);
  await ctx.db.patch(row._id, {
    realRunsStarted: row.realRunsStarted + 1,
    updatedAt: Date.now(),
  });
}

/** Holds the worst-case cost before the paid call. Null means the budget can't cover it. */
async function hold(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  micros: number,
  model: string,
  agentRunId?: Id<"agentRuns">,
): Promise<Id<"aiUsageEvents"> | null> {
  const row = await budgetRow(ctx, workspaceId);
  if (!canReserve(row, micros, false).ok) return null;
  await ctx.db.patch(row._id, {
    reservedMicros: row.reservedMicros + micros,
    updatedAt: Date.now(),
  });
  const usageId = await ctx.db.insert("aiUsageEvents", {
    workspaceId,
    ...(agentRunId ? { agentRunId } : {}),
    model,
    status: "reserved",
    reservedMicros: micros,
    costMicros: 0,
    inputTokens: 0,
    outputTokens: 0,
    at: Date.now(),
  });
  await ctx.scheduler.runAfter(EXPIRY_MS, internal.budget.settle, { usageId, usage: null });
  return usageId;
}

export const reserve = internalMutation({
  args: { agentRunId: v.id("agentRuns"), micros: v.number() },
  handler: async (ctx, { agentRunId, micros }): Promise<Id<"aiUsageEvents"> | null> => {
    const run = await ctx.db.get(agentRunId);
    if (!run) return null;
    const id = await hold(ctx, run.workspaceId, micros, RESEARCH_MODEL, agentRunId);
    // Marked before the call, so an agent that has to start again never pays for a second one.
    if (id) await ctx.db.patch(agentRunId, { model: RESEARCH_MODEL });
    return id;
  },
});

/** For one call that isn't part of a research run. */
export const reserveCall = internalMutation({
  args: { workspaceId: v.id("workspaces"), micros: v.number() },
  handler: (ctx, { workspaceId, micros }): Promise<Id<"aiUsageEvents"> | null> =>
    hold(ctx, workspaceId, micros, AI_MODEL),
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
