import { v } from "convex/values";
import { internal } from "./_generated/api";
import { workflow } from "./importWorkflow";

/**
 * One bounded research run. The paid step has NO automatic retry (retry: false): a retry would spend
 * budget the ledger has not reserved. Convex Workflow still owns the journal and durability (D22).
 */
export const researchOrganization = workflow
  .define({ args: { runId: v.id("researchRuns") }, returns: v.object({ outcome: v.string() }) })
  .handler(async (step, args): Promise<{ outcome: string }> => {
    return step.runAction(internal.researchActions.execute, args, { retry: false });
  });
