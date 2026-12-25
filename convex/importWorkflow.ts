import { WorkflowManager } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";

/**
 * Convex Workflow owns durable orchestration, the journal and configured transient retries (D22).
 * Application code owns validation, idempotency, authorization, business state and activation.
 */
export const workflow = new WorkflowManager(components.workflow, {
  workpoolOptions: {
    defaultRetryBehavior: { maxAttempts: 4, initialBackoffMs: 2_000, base: 2 },
    retryActionsByDefault: false,
  },
});

export const importRoster = workflow
  .define({
    args: { snapshotId: v.id("sourceSnapshots") },
    returns: v.object({ outcome: v.string() }),
  })
  .handler(async (step, args): Promise<{ outcome: string }> => {
    const staged = await step.runAction(internal.ingestionActions.fetchAndStage, args, {
      retry: true,
    });
    if (staged.outcome !== "staged") return { outcome: staged.outcome };
    const activation = await step.runMutation(internal.ingestionStore.activateSnapshot, args);
    return { outcome: activation.outcome };
  });
