import {
  canDecide,
  type Decision,
  effectiveState,
  isDismissReason,
  MAX_NOTE_LENGTH,
  onShortlist,
  type ReviewState,
  stateAfter,
} from "../../domain/discovery/review";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { audit } from "./auth";
import { fail } from "./errors";
import { loadActiveStrategy } from "./strategy";

/** Effective state of one organization: the accountStates row, else a legacy shortlist row means Saved. */
export async function effectiveStateOf(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  organizationId: Id<"organizations">,
): Promise<{
  state: ReviewState;
  row: Doc<"accountStates"> | null;
  shortlistRow: Doc<"shortlist"> | null;
}> {
  const row = await ctx.db
    .query("accountStates")
    .withIndex("by_workspace_org", (q) =>
      q.eq("workspaceId", workspaceId).eq("organizationId", organizationId),
    )
    .unique();
  const shortlistRow = await ctx.db
    .query("shortlist")
    .withIndex("by_workspace_org", (q) =>
      q.eq("workspaceId", workspaceId).eq("organizationId", organizationId),
    )
    .first();
  return { state: effectiveState(row?.state ?? null, shortlistRow !== null), row, shortlistRow };
}

/**
 * The single place a review decision is applied. It appends to accountReviews, updates the current
 * accountStates row, and keeps the shortlist in step (the shortlist holds exactly the Saved and
 * Escalated accounts), so Discovery, Shortlist and the star control cannot disagree. Escalating,
 * saving, dismissing or reopening never starts research or any paid operation.
 */
export async function applyDecision(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    organizationId: Id<"organizations">;
    decision: Decision;
    actor: string;
    reasonCode?: string | undefined;
    note?: string | undefined;
    batchId?: Id<"discoveryBatches"> | undefined;
  },
): Promise<{ state: ReviewState; changed: boolean }> {
  const org = await ctx.db.get(args.organizationId);
  if (!org || org.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
  if (args.batchId) {
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.workspaceId !== args.workspaceId) fail("NOT_FOUND", "Resource not found.");
  }
  if (args.reasonCode !== undefined && !isDismissReason(args.reasonCode)) {
    fail("INVALID_INPUT", "Unknown reason.");
  }
  if (args.note !== undefined && args.note.length > MAX_NOTE_LENGTH) {
    fail("INVALID_INPUT", `Notes are limited to ${MAX_NOTE_LENGTH} characters.`);
  }
  const {
    state: before,
    row,
    shortlistRow,
  } = await effectiveStateOf(ctx, args.workspaceId, args.organizationId);
  const after = stateAfter(args.decision);
  if (!canDecide(before, args.decision)) {
    fail("INVALID_INPUT", `A ${before} account cannot be set to ${after}. Reopen it first.`);
  }
  const wantsShortlist = onShortlist(after);
  // Same-state requests (double clicks, retries) are idempotent: no new history, no duplicate rows.
  if (after === before && wantsShortlist === (shortlistRow !== null)) {
    return { state: before, changed: false };
  }
  const now = Date.now();
  const strategy = await loadActiveStrategy(ctx, args.workspaceId);
  const reviewId = await ctx.db.insert("accountReviews", {
    workspaceId: args.workspaceId,
    organizationId: args.organizationId,
    decision: args.decision,
    ...(args.reasonCode === undefined ? {} : { reasonCode: args.reasonCode }),
    ...(args.note === undefined || args.note === "" ? {} : { note: args.note }),
    ...(args.batchId === undefined ? {} : { batchId: args.batchId }),
    policyVersion: strategy.policyKey,
    strategyRevision: strategy.revision,
    reviewedBy: args.actor,
    at: now,
  });
  const stateDoc = {
    workspaceId: args.workspaceId,
    organizationId: args.organizationId,
    state: after,
    reviewId,
    changedAt: now,
    changedBy: args.actor,
    ...(args.reasonCode === undefined ? {} : { reasonCode: args.reasonCode }),
  };
  if (row) await ctx.db.replace(row._id, stateDoc);
  else await ctx.db.insert("accountStates", stateDoc);
  if (wantsShortlist && !shortlistRow) {
    await ctx.db.insert("shortlist", {
      workspaceId: args.workspaceId,
      organizationId: args.organizationId,
      addedBy: args.actor,
      addedAt: now,
    });
    await audit(ctx, args.workspaceId, args.actor, "shortlist.added", org.externalId);
  } else if (!wantsShortlist && shortlistRow) {
    await ctx.db.delete(shortlistRow._id);
    await audit(ctx, args.workspaceId, args.actor, "shortlist.removed", org.externalId);
  }
  await audit(ctx, args.workspaceId, args.actor, `review.${args.decision}`, org.externalId);
  return { state: after, changed: true };
}
