import { v } from "convex/values";
import {
  type ActiveStrategy,
  cloneSettings,
  DEFAULT_SETTINGS,
  policyKeyOf,
  sameSettings,
  validateSettings,
} from "../domain/qualification/config";
import { SEMANTICS_VERSION } from "../domain/qualification/policy";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { loadActiveStrategy } from "./lib/strategy";

const settingV = v.object({ enabled: v.boolean(), weight: v.number() });
const dimensionsV = v.object({
  need: settingV,
  financial: settingV,
  vbc: settingV,
  readiness: settingV,
  scale: settingV,
  timing: settingV,
});

/** Members read the active strategy; only admins edit it (backend-enforced). */
export const active = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { membership } = await requireMember(ctx, args.workspaceId);
    const strategy = await loadActiveStrategy(ctx, args.workspaceId);
    return {
      revision: strategy.revision,
      settings: strategy.settings,
      policyKey: strategy.policyKey,
      isDefault: sameSettings(strategy.settings, DEFAULT_SETTINGS),
      defaults: DEFAULT_SETTINGS,
      canEdit: membership.roles.includes("admin"),
    };
  },
});

async function writeRevision(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  actor: string,
  kind: "saved" | "reset",
  expectedRevision: number,
  settings: ActiveStrategy["settings"],
): Promise<{ revision: number; policyKey: string; changed: boolean }> {
  const current = await loadActiveStrategy(ctx, workspaceId);
  // Optimistic concurrency: the editor saves against the revision it loaded. The read above and the
  // insert below share one transaction, so a concurrent save makes one of them retry and fail here.
  if (current.revision !== expectedRevision) {
    fail(
      "CONFLICT",
      `stale_revision: the strategy changed (now revision ${current.revision}). Reload before saving.`,
    );
  }
  if (sameSettings(current.settings, settings)) {
    return { revision: current.revision, policyKey: current.policyKey, changed: false };
  }
  const revision = current.revision + 1;
  const policyKey = await policyKeyOf(settings);
  await ctx.db.insert("qualificationStrategies", {
    workspaceId,
    revision,
    kind,
    semanticsVersion: SEMANTICS_VERSION,
    policyKey,
    dimensions: cloneSettings(settings),
    createdBy: actor,
    createdAt: Date.now(),
  });
  await audit(
    ctx,
    workspaceId,
    actor,
    kind === "reset" ? "qualification.strategy_reset" : "qualification.strategy_saved",
    `qualificationStrategy:${revision}`,
    `policy=${policyKey}`,
  );
  return { revision, policyKey, changed: true };
}

/** Admin only. Rejects invalid distributions; never redistributes weights. Inserts a new immutable revision. */
export const save = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    expectedRevision: v.number(),
    dimensions: dimensionsV,
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const checked = validateSettings(args.dimensions);
    if (!checked.ok) fail("INVALID_INPUT", checked.errors.join(" "));
    return writeRevision(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "saved",
      args.expectedRevision,
      checked.settings,
    );
  },
});

/** Admin only. Restores the original weights and enabled states as a NEW revision; history is kept. */
export const reset = mutation({
  args: { workspaceId: v.id("workspaces"), expectedRevision: v.number() },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    return writeRevision(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "reset",
      args.expectedRevision,
      DEFAULT_SETTINGS,
    );
  },
});
