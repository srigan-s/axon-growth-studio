import { v } from "convex/values";
import { normalizeRoles } from "../domain/authz";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { roleValidator } from "./lib/validators";

/** The caller's own token identifier, so a new user can give it to an admin. Reveals nothing else. */
export const whoami = query({
  args: {},
  handler: async (ctx): Promise<{ tokenIdentifier: string } | null> => {
    const identity = await ctx.auth.getUserIdentity();
    return identity ? { tokenIdentifier: identity.tokenIdentifier } : null;
  },
});

export const mine = query({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ workspaceId: Id<"workspaces">; name: string; roles: string[] }[]> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_subject", (q) => q.eq("subject", identity.tokenIdentifier))
      .take(20);
    const out: { workspaceId: Id<"workspaces">; name: string; roles: string[] }[] = [];
    for (const membership of memberships) {
      if (!membership.active) continue;
      const workspace = await ctx.db.get(membership.workspaceId);
      if (workspace)
        out.push({ workspaceId: workspace._id, name: workspace.name, roles: membership.roles });
    }
    return out;
  },
});

/** Admin-only. Grants or replaces roles for a subject; never lets the last active admin disappear. */
export const setRoles = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    subject: v.string(),
    roles: v.array(roleValidator),
    active: v.boolean(),
  },
  handler: async (ctx, args): Promise<void> => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const roles = normalizeRoles(args.roles);
    const target = await ctx.db
      .query("memberships")
      .withIndex("by_workspace_subject", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("subject", args.subject),
      )
      .unique();
    const all = await ctx.db
      .query("memberships")
      .withIndex("by_workspace_subject", (q) => q.eq("workspaceId", args.workspaceId))
      .take(500);
    const adminsAfter =
      all.filter((m) => {
        if (m.subject === args.subject) return args.active && roles.includes("admin");
        return m.active && m.roles.includes("admin");
      }).length + (target ? 0 : args.active && roles.includes("admin") ? 1 : 0);
    if (adminsAfter < 1) fail("CONFLICT", "A workspace must keep at least one active admin.");
    if (target) await ctx.db.patch(target._id, { roles, active: args.active });
    else {
      await ctx.db.insert("memberships", {
        workspaceId: args.workspaceId,
        subject: args.subject,
        roles,
        active: args.active,
        createdAt: Date.now(),
      });
    }
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "membership.set",
      args.subject,
      roles.join(","),
    );
  },
});

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId, ["admin"]);
    const rows = await ctx.db
      .query("memberships")
      .withIndex("by_workspace_subject", (q) => q.eq("workspaceId", workspaceId))
      .take(200);
    return rows.map(({ subject, roles, active }) => ({ subject, roles, active }));
  },
});
