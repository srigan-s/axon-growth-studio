import { v } from "convex/values";
import { createHttp } from "../domain/sources/http";
import { getTeamPapers } from "../domain/sources/openalex";
import { mapTeams } from "../domain/teams";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { teamMap } from "./lib/validators";

const YEARS = 3;
/** A read that hasn't finished by now is closed as failed, so it can't block the next one. */
const EXPIRY_MS = 5 * 60_000;

const day = (d: Date) => d.toISOString().slice(0, 10);
const rowOf = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("teamMaps")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();

export const get = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    return { known: Boolean(org.openalexId), row: await rowOf(ctx, organizationId) };
  },
});

export const check = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    const { openalexId } = assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (!openalexId) fail("CONFLICT", "There is no paper record for this organization.");
    const old = await rowOf(ctx, organizationId);
    if (old?.running) fail("CONFLICT", "Its papers are already being read.");
    const startedAt = Date.now();
    const started = { running: true, error: null, startedAt };
    const id =
      old?._id ??
      (await ctx.db.insert("teamMaps", {
        workspaceId,
        organizationId,
        readAt: null,
        found: null,
        ...started,
      }));
    if (old) await ctx.db.patch(id, started);
    await ctx.scheduler.runAfter(0, internal.teams.read, { id, startedAt, openalexId });
    await ctx.scheduler.runAfter(EXPIRY_MS, internal.teams.finish, {
      id,
      startedAt,
      error: "Reading its papers took too long and was stopped.",
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "teams.checked", organizationId);
  },
});

export const read = internalAction({
  args: { id: v.id("teamMaps"), startedAt: v.number(), openalexId: v.string() },
  handler: async (ctx, { id, startedAt, openalexId }) => {
    const from = new Date(startedAt);
    from.setUTCFullYear(from.getUTCFullYear() - YEARS);
    const since = day(from);
    try {
      const { papers, total } = await getTeamPapers(
        createHttp(),
        openalexId,
        // Some journals date a paper months ahead. Those are left for a later check.
        { from: since, to: day(new Date(startedAt)) },
        process.env.OPENALEX_API_KEY,
      );
      const found = { ...mapTeams(papers), papers: papers.length, total, since };
      await ctx.runMutation(internal.teams.finish, { id, startedAt, found });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const error = /\b429\b/.test(message)
        ? "OpenAlex's free daily limit has run out. Try again tomorrow."
        : message.slice(0, 240);
      await ctx.runMutation(internal.teams.finish, { id, startedAt, error });
    }
  },
});

/** Ignores an answer to a read that was already closed. */
export const finish = internalMutation({
  args: {
    id: v.id("teamMaps"),
    startedAt: v.number(),
    error: v.optional(v.string()),
    found: v.optional(teamMap),
  },
  handler: async (ctx, { id, startedAt, error, found }) => {
    const row = await ctx.db.get(id);
    if (!row?.running || row.startedAt !== startedAt) return;
    await ctx.db.patch(id, {
      running: false,
      error: error ?? null,
      ...(found ? { found, readAt: Date.now() } : {}),
    });
  },
});
