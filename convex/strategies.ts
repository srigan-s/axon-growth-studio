import { v } from "convex/values";
import { selectBatch } from "../domain/discovery";
import { StrategyConfig } from "../domain/strategy";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { allOrgs, emptyRun } from "./ingest";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { toCandidate } from "./lib/evidence";

const editors = ["admin", "analyst"] as const;

function parseConfig(raw: unknown): StrategyConfig {
  const parsed = StrategyConfig.safeParse(raw);
  if (!parsed.success)
    fail("INVALID_INPUT", parsed.error.issues[0]?.message ?? "The strategy is not valid.");
  return parsed.data;
}

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const candidates = (await allOrgs(ctx, workspaceId))
      .filter((o) => !o.duplicateOf && o.stage !== "archived")
      .map(toCandidate);
    const rows = await ctx.db
      .query("strategies")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(100);
    return rows
      .filter((s) => !s.archived)
      .map((s) => {
        const config = parseConfig(s.config);
        const { eligible, considered } = selectBatch(candidates, config, new Set());
        return { ...s, config, eligible, considered };
      });
  },
});

/** What a set of rules would select right now. Stores nothing. */
export const preview = query({
  args: { workspaceId: v.id("workspaces"), config: v.any() },
  handler: async (ctx, { workspaceId, config }) => {
    await requireMember(ctx, workspaceId);
    const parsed = StrategyConfig.safeParse(config);
    if (!parsed.success)
      return { error: parsed.error.issues[0]?.message ?? "The strategy is not valid." };
    const candidates = (await allOrgs(ctx, workspaceId))
      .filter((o) => !o.duplicateOf && o.stage !== "archived")
      .map(toCandidate);
    const { eligible, considered, exclusions } = selectBatch(candidates, parsed.data, new Set());
    return { error: null, eligible, considered, exclusions };
  },
});

export const save = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    strategyId: v.union(v.id("strategies"), v.null()),
    name: v.string(),
    description: v.string(),
    config: v.any(),
  },
  handler: async (ctx, { workspaceId, strategyId, ...input }): Promise<Id<"strategies">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const name = input.name.trim();
    if (!name || name.length > 120) fail("INVALID_INPUT", "Enter a name of up to 120 characters.");
    const row = {
      name,
      description: input.description.trim().slice(0, 600),
      config: parseConfig(input.config),
      updatedAt: Date.now(),
      updatedBy: identity.tokenIdentifier,
    };
    let id: Id<"strategies">;
    let version = 1;
    if (strategyId) {
      const old = assertOwned(await ctx.db.get(strategyId), workspaceId);
      version = old.version + 1;
      await ctx.db.patch(strategyId, { ...row, version });
      id = strategyId;
    } else
      id = await ctx.db.insert("strategies", {
        ...row,
        workspaceId,
        template: null,
        version,
        archived: false,
      });
    await audit(ctx, workspaceId, row.updatedBy, "strategy.saved", id, `version ${version}`);
    return id;
  },
});

export const archive = mutation({
  args: { workspaceId: v.id("workspaces"), strategyId: v.id("strategies") },
  handler: async (ctx, { workspaceId, strategyId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(strategyId), workspaceId);
    await ctx.db.patch(strategyId, { archived: true, updatedAt: Date.now() });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "strategy.archived", strategyId);
  },
});

/** Picks the next batch from the directory. Uses stored evidence only, so it costs nothing. */
export const runBatch = mutation({
  args: { workspaceId: v.id("workspaces"), strategyId: v.id("strategies") },
  handler: async (ctx, { workspaceId, strategyId }): Promise<Id<"discoveryRuns">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const s = assertOwned(await ctx.db.get(strategyId), workspaceId);
    if (s.archived) fail("CONFLICT", "This strategy is archived.");
    const config = parseConfig(s.config);
    const earlier = await ctx.db
      .query("discoveryRuns")
      .withIndex("by_strategy", (q) => q.eq("strategyId", strategyId))
      .order("desc")
      .take(200);
    const shown = new Set<string>(
      earlier.flatMap((r) => r.picks.map((p) => p.organizationId as string)),
    );
    const orgs = (await allOrgs(ctx, workspaceId)).filter(
      (o) => !o.duplicateOf && o.stage !== "archived",
    );
    if (!orgs.length) fail("CONFLICT", "The directory is empty. Load the public snapshot first.");
    const startedAt = Date.now();
    const b = selectBatch(orgs.map(toCandidate), config, shown);
    const runId = await ctx.db.insert("discoveryRuns", {
      ...emptyRun,
      workspaceId,
      kind: "batch",
      status: "completed",
      strategyId,
      strategyName: s.name,
      strategyVersion: s.version,
      config,
      queries: ["Stored organization directory"],
      done: b.considered,
      total: b.considered,
      eligible: b.eligible,
      exclusions: b.exclusions,
      picks: b.picks.map((p) => ({
        ...p,
        organizationId: p.organizationId as Id<"organizations">,
      })),
      actor: identity.tokenIdentifier,
      startedAt,
      finishedAt: Date.now(),
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "batch.run", runId, s.name);
    return runId;
  },
});
