import { vOnCompleteArgs } from "@convex-dev/workpool";
import { type Infer, v } from "convex/values";
import { entriesOf } from "../domain/demoAgent";
import type { PublicSource } from "../domain/examples";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { admitModelRun } from "./budget";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { demoMatches, demoRow, demoTrail, startDemoCheck, storedSources } from "./lib/demos";
import { demoModel } from "./lib/models";
import { swapDemo } from "./lib/solutions";
import { demoAgent, demoPapers, demoSearch, demoStep } from "./lib/validators";

const ofOrg = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };

export const get = query({
  args: ofOrg,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const row = await demoRow(ctx, organizationId);
    return {
      known: Boolean(org.openalexId),
      model: demoModel(true),
      check: row && {
        running: row.running,
        error: row.error,
        readAt: row.readAt,
        since: row.found?.since ?? null,
      },
      agent: row?.agent
        ? {
            model: row.agent.model,
            local: row.agent.local,
            at: row.agent.at,
            papers: row.agent.papers,
            read: row.agent.read,
            trail: entriesOf(row.agent.steps),
          }
        : null,
      matches: await demoMatches(ctx, organizationId),
    };
  },
});

/** What the agent has done so far. Null before it begins and after it is done. */
export const trail = query({
  args: ofOrg,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const row = await demoTrail(ctx, organizationId);
    return row && { model: row.model, papers: row.papers, trail: entriesOf(row.steps) };
  },
});

export const check = mutation({
  args: ofOrg,
  handler: async (ctx, { workspaceId, organizationId }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const paid = demoModel(true) === "claude";
    if (paid) await admitModelRun(ctx, workspaceId, "ANTHROPIC_API_KEY");
    await startDemoCheck(ctx, org, paid);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "demos.checked", organizationId);
  },
});

const theCheck = { id: v.id("demoChecks"), startedAt: v.number() };
type Check = { id: Id<"demoChecks">; startedAt: number };

/** Null when this check was already closed, so an answer that comes too late is ignored. */
async function openCheck(ctx: QueryCtx, { id, startedAt }: Check) {
  const row = await ctx.db.get(id);
  return row?.running && row.startedAt === startedAt ? row : null;
}
async function clearTrail(ctx: MutationCtx, { organizationId }: Doc<"demoChecks">) {
  const old = await demoTrail(ctx, organizationId);
  if (old) await ctx.db.delete(old._id);
}

export const library = internalQuery({
  args: theCheck,
  handler: async (
    ctx,
    args,
  ): Promise<{ who: string; workspaceId: Id<"workspaces">; stored: PublicSource[] } | null> => {
    const row = await openCheck(ctx, args);
    const org = row && (await ctx.db.get(row.organizationId));
    return (
      org && {
        who: org.name,
        workspaceId: org.workspaceId,
        stored: await storedSources(ctx, org._id),
      }
    );
  },
});

/** Opens the trail that people can follow while the agent works. */
export const begin = internalMutation({
  args: { ...theCheck, ...demoSearch },
  handler: async (ctx, { id, startedAt, ...search }): Promise<Id<"demoTrails"> | null> => {
    const row = await openCheck(ctx, { id, startedAt });
    if (!row) return null;
    await clearTrail(ctx, row);
    const { workspaceId, organizationId } = row;
    return ctx.db.insert("demoTrails", { workspaceId, organizationId, ...search, steps: [] });
  },
});

/** False once the check was closed, which tells the agent to stop. */
export const step = internalMutation({
  args: { trail: v.id("demoTrails"), step: demoStep },
  handler: async (ctx, args): Promise<boolean> => {
    const row = await ctx.db.get(args.trail);
    if (!row) return false;
    await ctx.db.patch(row._id, { steps: [...row.steps, args.step] });
    return true;
  },
});

/** Papers and an error can come together, when they were read but the model then failed. */
const outcome = {
  error: v.optional(v.string()),
  found: v.optional(demoPapers),
  agent: v.optional(demoAgent),
};
async function close(
  ctx: MutationCtx,
  { id, startedAt }: Check,
  { error, found, agent }: { [K in keyof typeof outcome]?: Infer<(typeof outcome)[K]> },
) {
  const row = await openCheck(ctx, { id, startedAt });
  if (!row) return;
  await clearTrail(ctx, row);
  await ctx.db.patch(id, {
    running: false,
    error: error ?? null,
    ...(found ? { found, readAt: Date.now() } : {}),
    ...(agent ? { agent } : {}),
  });
  const org = await ctx.db.get(row.organizationId);
  if (org) await swapDemo(ctx, org);
}

export const finish = internalMutation({
  args: { ...theCheck, ...outcome },
  handler: (ctx, { id, startedAt, ...result }) => close(ctx, { id, startedAt }, result),
});

/** Runs after every check. One that crashed is still open, and would block the next one. */
export const closed = internalMutation({
  args: vOnCompleteArgs(v.object(theCheck)),
  handler: (ctx, { context }) =>
    close(ctx, context, { error: "Reading its papers stopped before it was done." }),
});
