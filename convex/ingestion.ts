import { start } from "@convex-dev/workflow";
import { v } from "convex/values";
import { isDatasetKey } from "../domain/datasets";
import { SHA256_PATTERN } from "../domain/hash";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, mutation } from "./_generated/server";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { ROSTER_SOURCE, SOURCES } from "./sources";

type Provenance =
  | { kind: "original" }
  | { kind: "sanitized_fixture"; originalSha256: string; derivation: string };

export type StartArgs = {
  workspaceId: Id<"workspaces">;
  expectedSha256: string;
  operationKey: string;
  actor: string;
  provenance: Provenance;
  datasetKey?: string;
};

/**
 * Creates the staging snapshot and starts the durable workflow. Idempotent by operation key and by
 * expected hash: re-requesting an import that is already running, validated or active returns the
 * existing snapshot instead of creating a second one.
 */
export async function createAndStart(
  ctx: MutationCtx,
  args: StartArgs,
): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean }> {
  const datasetKey = args.datasetKey ?? ROSTER_SOURCE.datasetKey;
  if (!isDatasetKey(datasetKey)) fail("INVALID_INPUT", "Unknown dataset.");
  const source = SOURCES[datasetKey];
  if (!SHA256_PATTERN.test(args.expectedSha256))
    fail("INVALID_INPUT", "expectedSha256 must be 64 hex characters.");
  if (args.operationKey.length < 8 || args.operationKey.length > 100) {
    fail("INVALID_INPUT", "operationKey must be 8-100 characters.");
  }
  const byOperation = await ctx.db
    .query("sourceSnapshots")
    .withIndex("by_workspace_operation", (q) =>
      q.eq("workspaceId", args.workspaceId).eq("operationKey", args.operationKey),
    )
    .first();
  if (byOperation) return { snapshotId: byOperation._id, deduped: true };

  const sameBytes = await ctx.db
    .query("sourceSnapshots")
    .withIndex("by_workspace_expected", (q) =>
      q
        .eq("workspaceId", args.workspaceId)
        .eq("datasetKey", datasetKey)
        .eq("expectedSha256", args.expectedSha256),
    )
    .collect();
  const live = sameBytes.find(
    (s) => s.status === "staging" || s.status === "validated" || s.status === "active",
  );
  if (live) return { snapshotId: live._id, deduped: true };

  const state = await ctx.db
    .query("datasetState")
    .withIndex("by_workspace_dataset", (q) =>
      q.eq("workspaceId", args.workspaceId).eq("datasetKey", datasetKey),
    )
    .unique();
  const snapshotId = await ctx.db.insert("sourceSnapshots", {
    workspaceId: args.workspaceId,
    datasetKey,
    status: "staging",
    expectedSha256: args.expectedSha256,
    provenance: args.provenance,
    sourceUrl: source.url,
    periodStart: source.periodStart,
    periodEnd: source.periodEnd,
    parserVersion: source.parserVersion,
    baseSnapshotId: state?.activeSnapshotId ?? null,
    operationKey: args.operationKey,
    createdBy: args.actor,
    createdAt: Date.now(),
  });
  const workflowId = await start(
    ctx,
    internal.importWorkflow.importRoster,
    { snapshotId },
    { onComplete: internal.ingestionStore.onImportComplete, context: { snapshotId } },
  );
  await ctx.db.patch(snapshotId, { workflowId: String(workflowId) });
  await audit(ctx, args.workspaceId, args.actor, "import.started", snapshotId);
  return { snapshotId, deduped: false };
}

/** Admin-only. The source URL is resolved server-side; the client supplies only the expected hash. */
export const startRosterImport = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    expectedSha256: v.string(),
    operationKey: v.string(),
  },
  handler: async (ctx, args): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean }> => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    return createAndStart(ctx, {
      ...args,
      actor: identity.tokenIdentifier,
      provenance: { kind: "original" },
    });
  },
});

/**
 * Admin-only. Imports the pinned CMS roster: URL and expected hash both come from server config, so
 * the browser supplies nothing but the workspace. Re-running while the same bytes are already active
 * (or importing) returns the existing snapshot.
 */
export const startPinnedRosterImport = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean }> => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    return createAndStart(ctx, {
      workspaceId: args.workspaceId,
      expectedSha256: ROSTER_SOURCE.pinnedSha256,
      operationKey: `pinned-${ROSTER_SOURCE.pinnedSha256.slice(0, 8)}-${Date.now()}`,
      actor: identity.tokenIdentifier,
      provenance: { kind: "original" },
    });
  },
});

/**
 * Operator-only (internal: not callable from browsers). Same pinned import as the admin button, for
 * scripted setup:  bunx convex run ingestion:operatorImport '{"workspaceId":"<id>"}'
 */
export const operatorImport = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean }> => {
    return createAndStart(ctx, {
      workspaceId: args.workspaceId,
      expectedSha256: ROSTER_SOURCE.pinnedSha256,
      operationKey: `operator-${ROSTER_SOURCE.pinnedSha256.slice(0, 8)}-${Date.now()}`,
      actor: "system:operator",
      provenance: { kind: "original" },
    });
  },
});

const datasetKeyArg = v.union(
  v.literal("mssp_roster"),
  v.literal("mssp_py2024_results"),
  v.literal("mssp_participants"),
);

/** Admin-only. Imports any registered pinned dataset; URL and hash come from server config. */
export const startPinnedImport = mutation({
  args: { workspaceId: v.id("workspaces"), datasetKey: datasetKeyArg },
  handler: async (ctx, args): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean }> => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const source = SOURCES[args.datasetKey];
    return createAndStart(ctx, {
      workspaceId: args.workspaceId,
      datasetKey: args.datasetKey,
      expectedSha256: source.pinnedSha256,
      operationKey: `pinned-${args.datasetKey}-${source.pinnedSha256.slice(0, 8)}-${Date.now()}`,
      actor: identity.tokenIdentifier,
      provenance: { kind: "original" },
    });
  },
});

/** Operator-only: bunx convex run ingestion:operatorImportDataset '{"workspaceId":"<id>","datasetKey":"mssp_py2024_results"}' */
export const operatorImportDataset = internalMutation({
  args: { workspaceId: v.id("workspaces"), datasetKey: datasetKeyArg },
  handler: async (ctx, args): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean }> => {
    const source = SOURCES[args.datasetKey];
    return createAndStart(ctx, {
      workspaceId: args.workspaceId,
      datasetKey: args.datasetKey,
      expectedSha256: source.pinnedSha256,
      operationKey: `operator-${args.datasetKey}-${source.pinnedSha256.slice(0, 8)}-${Date.now()}`,
      actor: "system:operator",
      provenance: { kind: "original" },
    });
  },
});
