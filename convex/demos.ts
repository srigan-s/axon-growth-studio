import { v } from "convex/values";
import { onDesign, readSource } from "../domain/examples";
import { createHttp } from "../domain/sources/http";
import { getDemoPapers, whyUnread } from "../domain/sources/openalex";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, mutation, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { demoMatches, demoRow, startDemoCheck } from "./lib/demos";
import { demoPapers } from "./lib/validators";

const YEARS = 5;
const day = (d: Date) => d.toISOString().slice(0, 10);

export const get = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const row = await demoRow(ctx, organizationId);
    return {
      known: Boolean(org.openalexId),
      check: row && {
        running: row.running,
        error: row.error,
        readAt: row.readAt,
        since: row.found?.since ?? null,
      },
      matches: await demoMatches(ctx, organizationId),
    };
  },
});

export const check = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    await startDemoCheck(ctx, assertOwned(await ctx.db.get(organizationId), workspaceId));
    await audit(ctx, workspaceId, identity.tokenIdentifier, "demos.checked", organizationId);
  },
});

export const read = internalAction({
  args: { id: v.id("demoChecks"), startedAt: v.number(), openalexId: v.string() },
  handler: async (ctx, { id, startedAt, openalexId }) => {
    const from = new Date(startedAt);
    from.setUTCFullYear(from.getUTCFullYear() - YEARS);
    const since = day(from);
    try {
      const papers = await getDemoPapers(
        createHttp(),
        openalexId,
        // Some journals date a paper months ahead. Those are left for a later check.
        { from: since, to: day(new Date(startedAt)) },
        process.env.OPENALEX_API_KEY,
      );
      const found = {
        since,
        papers: papers.filter(onDesign).flatMap((p) => {
          const { paper: _, ...reading } = readSource({ ...p, paper: true });
          return reading.marks.length ? [reading] : [];
        }),
      };
      await ctx.runMutation(internal.demos.finish, { id, startedAt, found });
    } catch (e) {
      await ctx.runMutation(internal.demos.finish, { id, startedAt, error: whyUnread(e) });
    }
  },
});

/** Ignores an answer to a check that was already closed. */
export const finish = internalMutation({
  args: {
    id: v.id("demoChecks"),
    startedAt: v.number(),
    error: v.optional(v.string()),
    found: v.optional(demoPapers),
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
