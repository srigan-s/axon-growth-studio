import { aboutThisTry, readFeedback } from "../../domain/feedback";
import { readScorecard } from "../../domain/pilot";
import { type PilotFacts, type PlanDates, type PlanStep, stepOf } from "../../domain/plans";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { cardsOf } from "./pilots";

export const planRows = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("planSteps")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .take(3);

export function readPlan(rows: readonly Doc<"planSteps">[]) {
  const of = (step: PlanStep) => rows.find((r) => r.step === step);
  const dates: PlanDates = {
    explore: of("explore")?.startedAt ?? null,
    evaluate: of("evaluate")?.startedAt ?? null,
    enterprise: of("enterprise")?.startedAt ?? null,
  };
  return {
    dates,
    step: stepOf(dates)?.key ?? null,
    prices: {
      evaluate: of("evaluate")?.price ?? null,
      enterprise: of("enterprise")?.price ?? null,
    },
  };
}

/** What the pilot has shown so far. Nothing here is typed in for the plan. */
export async function pilotFacts(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  rows: readonly Doc<"planSteps">[],
): Promise<PilotFacts & { begun: boolean }> {
  const ready = await ctx.db
    .query("readiness")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .take(10);
  const newest = await cardsOf(ctx, organizationId).first();
  const begun = ready.length > 0 || Boolean(newest) || rows.some((r) => r.startedAt !== null);
  const security = ready.some((r) => r.item === "security");
  // Testing on their own data needs its own questions, so a card from the free weeks stops counting.
  const paid = rows.find((r) => r.step === "evaluate" && r.startedAt !== null);
  const card = newest && (!paid || (newest.agreedAt ?? 0) >= paid.at) ? newest : null;
  if (!card) return { passed: null, keep: null, security, begun };
  const result = readScorecard(card);
  const said = await ctx.db
    .query("feedback")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .order("desc")
    .take(100);
  const verdict = readFeedback(aboutThisTry(said, card));
  return {
    passed: result.done ? result.passed : null,
    keep: verdict.total ? verdict.liked : null,
    security,
    begun,
  };
}
