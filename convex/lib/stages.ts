import { STAGES, type Stage } from "../../domain/stages";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export async function moveStage(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  to: Stage,
  actor: string,
  note: string | null = null,
) {
  if (org.stage === to) return;
  await ctx.db.patch(org._id, { stage: to, updatedAt: Date.now() });
  await ctx.db.insert("pipelineEvents", {
    workspaceId: org.workspaceId,
    organizationId: org._id,
    from: org.stage,
    to,
    actor,
    note,
    at: Date.now(),
  });
}

/** Work in the app may move an organization forward, never back, and never out of a closed stage. */
export async function advanceStage(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  to: Stage,
  actor: string,
) {
  const closed = org.stage === "won" || org.stage === "lost" || org.stage === "archived";
  if (!closed && STAGES.indexOf(to) > STAGES.indexOf(org.stage))
    await moveStage(ctx, org, to, actor);
}
