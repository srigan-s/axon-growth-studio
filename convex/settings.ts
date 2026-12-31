import { v } from "convex/values";
import { CAPABILITIES } from "../domain/capabilities";
import { mutation, query } from "./_generated/server";
import { aiLimit, budgetRow, readBudget } from "./budget";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { hasResearchKey } from "./lib/models";

export const get = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const { limitMicros, spentMicros, reservedMicros, realRunsStarted, realRunsLimit } =
      await readBudget(ctx, workspaceId);
    const budget = { limitMicros, spentMicros, reservedMicros, realRunsStarted, realRunsLimit };
    return {
      budget,
      modelAvailable: hasResearchKey(),
      aiLimit: hasResearchKey() ? aiLimit(budget) : null,
      openAlexKey: Boolean(process.env.OPENALEX_API_KEY),
    };
  },
});

export const capabilities = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("capabilities")
      .withIndex("by_workspace_key", (q) => q.eq("workspaceId", workspaceId))
      .take(100);
    const order = new Map(CAPABILITIES.map((c, i) => [c.key, i]));
    return rows.sort((a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99));
  },
});

/** A disabled capability is ignored the next time an organization is assessed. */
export const setCapability = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    capabilityId: v.id("capabilities"),
    enabled: v.boolean(),
  },
  handler: async (ctx, { workspaceId, capabilityId, enabled }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin"]);
    const c = assertOwned(await ctx.db.get(capabilityId), workspaceId);
    await ctx.db.patch(capabilityId, { enabled, updatedAt: Date.now() });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      enabled ? "capability.enabled" : "capability.disabled",
      capabilityId,
      c.name,
    );
  },
});

export const setBudget = mutation({
  args: { workspaceId: v.id("workspaces"), limitUsd: v.number(), runLimit: v.number() },
  handler: async (ctx, { workspaceId, limitUsd, runLimit }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin"]);
    if (!(limitUsd >= 0 && limitUsd <= 500))
      fail("INVALID_INPUT", "Enter a budget between $0 and $500.");
    if (!Number.isInteger(runLimit) || runLimit < 0 || runLimit > 1000)
      fail("INVALID_INPUT", "Enter a run limit between 0 and 1,000.");
    const row = await budgetRow(ctx, workspaceId);
    await ctx.db.patch(row._id, {
      limitMicros: Math.round(limitUsd * 1_000_000),
      realRunsLimit: runLimit,
      updatedAt: Date.now(),
    });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "budget.changed",
      row._id,
      `$${limitUsd}, ${runLimit} runs`,
    );
  },
});
