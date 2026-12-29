import { v } from "convex/values";
import { ASK_LENGTH, askKey } from "../domain/asks";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";

/** Every request in the workspace. A merged record's requests count for the organization it became. */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const asks = await ctx.db
      .query("asks")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(1000);
    const orgs = new Map<Id<"organizations">, Doc<"organizations"> | null>();
    for (const { organizationId } of asks)
      if (!orgs.has(organizationId)) {
        let org = await ctx.db.get(organizationId);
        while (org?.duplicateOf) org = await ctx.db.get(org.duplicateOf);
        orgs.set(organizationId, org);
      }
    return asks.flatMap(({ _id, organizationId, ask, at }) => {
      const org = orgs.get(organizationId);
      return org ? [{ id: _id, organizationId: org._id, company: org.name, ask, at }] : [];
    });
  },
});

export const add = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    ask: v.string(),
  },
  handler: async (ctx, { workspaceId, organizationId, ...a }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const ask = a.ask.trim();
    const key = askKey(ask);
    if (!key || ask.length > ASK_LENGTH)
      fail("INVALID_INPUT", `Say what they asked for in up to ${ASK_LENGTH} characters.`);
    const theirs = await ctx.db
      .query("asks")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .collect();
    if (theirs.some((x) => askKey(x.ask) === key))
      fail("CONFLICT", "That is already written down for this organization.");
    await ctx.db.insert("asks", {
      workspaceId,
      organizationId,
      ask,
      actor: identity.tokenIdentifier,
      at: Date.now(),
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "ask.added", organizationId, ask);
  },
});

export const remove = mutation({
  args: { workspaceId: v.id("workspaces"), id: v.id("asks") },
  handler: async (ctx, { workspaceId, id }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    const { ask, organizationId } = assertOwned(await ctx.db.get(id), workspaceId);
    await ctx.db.delete(id);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "ask.removed", organizationId, ask);
  },
});
