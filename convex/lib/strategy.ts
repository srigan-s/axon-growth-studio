import {
  type ActiveStrategy,
  DEFAULT_ACTIVE_STRATEGY,
  policyKeyOf,
} from "../../domain/qualification/config";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * The workspace's active qualification strategy: its highest immutable revision, or the implicit
 * default (revision 0) when none was ever saved. Reads never write. The policy key is recomputed under
 * the CURRENT scoring semantics, so a score is always labelled by the semantics that produced it; the
 * key stored on a revision row is provenance of when it was written.
 */
export async function loadActiveStrategy(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
): Promise<ActiveStrategy> {
  const row = await ctx.db
    .query("qualificationStrategies")
    .withIndex("by_workspace_revision", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();
  if (!row) return DEFAULT_ACTIVE_STRATEGY;
  return {
    revision: row.revision,
    settings: row.dimensions,
    policyKey: await policyKeyOf(row.dimensions),
  };
}
