import { WorkflowManager } from "@convex-dev/workflow";
import { v } from "convex/values";
import { CONCURRENCY } from "../domain/people/credits";
import { components, internal } from "./_generated/api";

/**
 * Discovery runs on its own Workflow component instance, whose workpool caps in-flight steps at
 * CONCURRENCY. Per-workspace admission alone cannot bound the provider across workspaces; the shared
 * default instance (imports, research) would also let discovery crowd out or be crowded by them.
 */
const leadershipWorkflow = new WorkflowManager(components.leadershipWorkflow, {
  workpoolOptions: {
    maxParallelism: CONCURRENCY,
    retryActionsByDefault: false,
    defaultRetryBehavior: { maxAttempts: 1, initialBackoffMs: 1_000, base: 2 },
  },
});

/**
 * One discovery batch (D22, D38). Runs go in waves of CONCURRENCY so a halting failure stops the rest of
 * the batch; the instance's workpool bounds in-flight provider calls at two across workspaces, and the
 * start mutation admits one active batch per workspace. The paid step
 * has NO automatic retry: a retry could be billed a second time. A halting failure (auth, credits,
 * unexpected charge) releases the rest of the batch without calling the provider.
 */
export const discoverBatch = leadershipWorkflow
  .define({
    args: { runIds: v.array(v.id("leadershipRuns")) },
    returns: v.object({ ran: v.number(), skipped: v.number() }),
  })
  .handler(async (step, args): Promise<{ ran: number; skipped: number }> => {
    let halted = false;
    let ran = 0;
    let skipped = 0;
    for (let i = 0; i < args.runIds.length; i += CONCURRENCY) {
      const wave = args.runIds.slice(i, i + CONCURRENCY);
      if (halted) {
        for (const runId of wave) {
          await step.runMutation(internal.leadership.skipRun, { runId, errorCode: "batch_halted" });
        }
        skipped += wave.length;
        continue;
      }
      const results = await Promise.all(
        wave.map((runId) =>
          step.runAction(internal.leadershipActions.execute, { runId }, { retry: false }),
        ),
      );
      ran += wave.length;
      if (results.some((r) => r.halt)) halted = true;
    }
    return { ran, skipped };
  });
