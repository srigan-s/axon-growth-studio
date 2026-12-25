import { WorkflowManager } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";

export const workflow = new WorkflowManager(components.workflow, {
  workpoolOptions: {
    defaultRetryBehavior: { maxAttempts: 4, initialBackoffMs: 2000, base: 2 },
    retryActionsByDefault: false,
  },
});

/** Agents run in order. Each one skips itself if it already finished, so a restarted run resumes. */
export const research = workflow
  .define({ args: { runId: v.id("researchRuns") }, returns: v.null() })
  .handler(async (step, { runId }): Promise<null> => {
    for (const agent of ["organization", "scientific", "commercial"] as const)
      await step.runAction(internal.researchActions.gather, { runId, agent }, { retry: true });
    for (const agent of ["verification", "fit", "architect", "outreach"] as const)
      await step.runMutation(internal.research.decideStep, { runId, agent });
    return null;
  });
