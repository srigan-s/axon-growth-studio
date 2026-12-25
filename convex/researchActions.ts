"use node";
import { v } from "convex/values";
import { costMicros, emptyUsage, RESEARCH_RESERVE_MICROS } from "../domain/research/budget";
import { checksFor } from "../domain/research/checks";
import { interpretOutcome } from "../domain/research/interpret";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { anthropicProvider } from "./lib/anthropicResearch";

/**
 * The only place the Anthropic key is read (process.env, never logged, never stored or returned).
 * All provider text is untrusted: it is parsed and validated before anything is persisted.
 */
export const execute = internalAction({
  args: { runId: v.id("researchRuns") },
  returns: v.object({ outcome: v.string() }),
  handler: async (ctx, args): Promise<{ outcome: string }> => {
    const subject = await ctx.runQuery(internal.research.loadSubject, { runId: args.runId });
    if (!subject || subject.status !== "running") return { outcome: "skipped" };
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) {
      await ctx.runMutation(internal.research.finalizeRun, {
        runId: args.runId,
        status: "failed",
        error: "provider_not_configured",
        costMicros: 0,
      });
      return { outcome: "failed" };
    }
    let outcome: Awaited<ReturnType<ReturnType<typeof anthropicProvider>>>;
    try {
      outcome = await anthropicProvider(key)(subject);
    } catch (error) {
      const e = error as {
        message?: string;
        usage?: ReturnType<typeof emptyUsage>;
        billingUncertain?: boolean;
      };
      const usage = e.usage ?? emptyUsage();
      const spent = costMicros(usage);
      await ctx.runMutation(internal.research.finalizeRun, {
        runId: args.runId,
        status: "failed",
        error: String(e.message ?? "provider_error").slice(0, 80),
        usage,
        // An ambiguous failure (timeout/5xx) may have been billed: charge the full reservation.
        costMicros: e.billingUncertain ? Math.max(spent, RESEARCH_RESERVE_MICROS) : spent,
      });
      return { outcome: "failed" };
    }
    const decision = interpretOutcome(outcome, new Date().toISOString());
    const spent = costMicros(outcome.usage);
    await ctx.runMutation(internal.research.finalizeRun, {
      runId: args.runId,
      status: decision.status,
      ...(decision.status === "failed"
        ? { error: decision.error }
        : { result: decision.result, checks: checksFor(decision.result, outcome.pages) }),
      usage: outcome.usage,
      costMicros: spent,
    });
    return { outcome: decision.status };
  },
});
