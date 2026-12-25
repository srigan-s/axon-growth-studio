import type { Cell } from "../domain/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";

type Cells = { column: string; cell: Cell }[];
export type ActiveSnapshot = Doc<"sourceSnapshots">;

const MAX_RECORDS = 5_001;
const DATASETS = ["mssp_roster", "mssp_py2024_results", "mssp_participants"] as const;
type Dataset = (typeof DATASETS)[number];

export type EnrichmentSet = {
  snapshots: Record<Dataset, ActiveSnapshot | null>;
  roster: Map<string, Cells>;
  py2024: Map<string, Cells>;
  participants: Map<string, Cells>;
};

async function recordsOf(
  ctx: QueryCtx,
  snapshotId: Id<"sourceSnapshots">,
): Promise<Map<string, Cells>> {
  const docs = await ctx.db
    .query("sourceRecords")
    .withIndex("by_snapshot_key", (q) => q.eq("snapshotId", snapshotId))
    .take(MAX_RECORDS);
  return new Map(docs.map((doc) => [doc.rowKey, doc.cells as Cells]));
}

/** Active snapshot and records of every scoring dataset. Missing datasets yield empty maps. */
export async function loadEnrichment(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
): Promise<EnrichmentSet> {
  const snapshots: Record<Dataset, ActiveSnapshot | null> = {
    mssp_roster: null,
    mssp_py2024_results: null,
    mssp_participants: null,
  };
  const maps: Record<Dataset, Map<string, Cells>> = {
    mssp_roster: new Map(),
    mssp_py2024_results: new Map(),
    mssp_participants: new Map(),
  };
  for (const key of DATASETS) {
    const state = await ctx.db
      .query("datasetState")
      .withIndex("by_workspace_dataset", (q) =>
        q.eq("workspaceId", workspaceId).eq("datasetKey", key),
      )
      .unique();
    const snapshot = state?.activeSnapshotId ? await ctx.db.get(state.activeSnapshotId) : null;
    if (!snapshot || snapshot.workspaceId !== workspaceId) continue;
    snapshots[key] = snapshot;
    maps[key] = await recordsOf(ctx, snapshot._id);
  }
  return {
    snapshots,
    roster: maps.mssp_roster,
    py2024: maps.mssp_py2024_results,
    participants: maps.mssp_participants,
  };
}
