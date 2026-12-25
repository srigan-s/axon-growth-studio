import { v } from "convex/values";
import { CAPABILITIES } from "../domain/capabilities";
import { type Identity, resolve } from "../domain/entity";
import { STRATEGY_TEMPLATES } from "../domain/templates";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { newOrgFields, reassess, saveSources, sizeBand } from "./lib/evidence";
import { orgIdentity, rawSource, runStatus } from "./lib/validators";

const registryType = v.union(
  v.literal("company"),
  v.literal("education"),
  v.literal("facility"),
  v.literal("nonprofit"),
);

export const activeRun = async (
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
): Promise<Doc<"discoveryRuns"> | null> =>
  (
    await ctx.db
      .query("discoveryRuns")
      .withIndex("by_workspace_started", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(20)
  ).find((r) => r.status === "running" || r.status === "pending") ?? null;

export const emptyRun = {
  queries: [],
  providers: [],
  done: 0,
  total: 0,
  added: 0,
  updated: 0,
  duplicates: 0,
  eligible: 0,
  exclusions: [],
  picks: [],
  apiCalls: 0,
  errors: [],
  cancelRequested: false,
  nextPage: null,
  strategyName: null,
  strategyVersion: null,
};

/** Capability catalog and strategy templates. Runs once; later edits are never overwritten. */
async function ensureDefaults(ctx: MutationCtx, workspaceId: Id<"workspaces">, actor: string) {
  const now = Date.now();
  const have = await ctx.db
    .query("capabilities")
    .withIndex("by_workspace_key", (q) => q.eq("workspaceId", workspaceId))
    .first();
  if (!have)
    for (const c of CAPABILITIES)
      await ctx.db.insert("capabilities", { workspaceId, ...c, enabled: true, updatedAt: now });
  const strategy = await ctx.db
    .query("strategies")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .first();
  if (!strategy)
    for (const t of STRATEGY_TEMPLATES)
      await ctx.db.insert("strategies", {
        workspaceId,
        name: t.name,
        description: t.description,
        template: t.key,
        config: t.config,
        version: 1,
        archived: false,
        updatedAt: now,
        updatedBy: actor,
      });
}

/** Loads the public-record snapshot kept in the repository. Makes no network or model calls. */
export const loadSnapshot = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }): Promise<Id<"discoveryRuns">> => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    if (await activeRun(ctx, workspaceId)) fail("CONFLICT", "Another ingestion is still running.");
    const actor = identity.tokenIdentifier;
    await ensureDefaults(ctx, workspaceId, actor);
    const runId = await ctx.db.insert("discoveryRuns", {
      ...emptyRun,
      workspaceId,
      kind: "snapshot",
      status: "running",
      config: {},
      providers: ["openalex", "europepmc", "nih_reporter", "clinicaltrials"],
      queries: ["data/snapshot.json"],
      actor,
      startedAt: Date.now(),
      finishedAt: null,
    });
    await ctx.scheduler.runAfter(0, internal.ingestActions.snapshot, { runId, from: 0 });
    await audit(ctx, workspaceId, actor, "ingestion.started", runId, "snapshot");
    return runId;
  },
});

/** Searches OpenAlex for more organizations, continuing from the page the last search reached. */
export const searchRegistry = mutation({
  args: { workspaceId: v.id("workspaces"), type: registryType, limit: v.number() },
  handler: async (ctx, { workspaceId, type, limit }): Promise<Id<"discoveryRuns">> => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    if (!Number.isInteger(limit) || limit < 1 || limit > 25)
      fail("INVALID_INPUT", "Choose between 1 and 25 organizations.");
    if (await activeRun(ctx, workspaceId)) fail("CONFLICT", "Another ingestion is still running.");
    const actor = identity.tokenIdentifier;
    await ensureDefaults(ctx, workspaceId, actor);
    const earlier = await ctx.db
      .query("discoveryRuns")
      .withIndex("by_workspace_started", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(200);
    const last = earlier.find(
      (r) => r.kind === "registry" && r.config?.type === type && r.nextPage !== null,
    );
    const page = last?.nextPage ?? 1;
    const runId = await ctx.db.insert("discoveryRuns", {
      ...emptyRun,
      workspaceId,
      kind: "registry",
      status: "running",
      config: { type, limit, page },
      providers: ["openalex"],
      actor,
      startedAt: Date.now(),
      finishedAt: null,
    });
    await ctx.scheduler.runAfter(0, internal.ingestActions.registry, { runId, type, limit, page });
    await audit(ctx, workspaceId, actor, "ingestion.started", runId, `openalex ${type}`);
    return runId;
  },
});

export const cancel = mutation({
  args: { workspaceId: v.id("workspaces"), runId: v.id("discoveryRuns") },
  handler: async (ctx, { workspaceId, runId }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    const run = assertOwned(await ctx.db.get(runId), workspaceId);
    if (run.status !== "running") fail("CONFLICT", "This run has already finished.");
    // The worker may already be gone, so the run closes here. The flag stops one that is still going.
    await ctx.db.patch(runId, {
      cancelRequested: true,
      status: "cancelled",
      finishedAt: Date.now(),
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "ingestion.cancelled", runId);
  },
});

export const runs = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    return ctx.db
      .query("discoveryRuns")
      .withIndex("by_workspace_started", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(60);
  },
});

const identityOf = (o: Doc<"organizations">): Identity => ({
  id: o._id,
  name: o.name,
  aliases: o.aliases,
  domain: o.domain,
  openalexId: o.openalexId,
  rorId: o.rorId,
  country: o.country,
});

export const allOrgs = (ctx: QueryCtx, workspaceId: Id<"workspaces">) =>
  ctx.db
    .query("organizations")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(1000);

/** Upserts one organization with its sources and scores it. Running it twice changes nothing. */
export const ingestOrg = internalMutation({
  args: {
    runId: v.id("discoveryRuns"),
    identity: v.object(orgIdentity),
    typeSource: v.union(v.literal("curated"), v.literal("registry")),
    sources: v.array(rawSource),
  },
  handler: async (ctx, { runId, identity, typeSource, sources }): Promise<boolean> => {
    const run = await ctx.db.get(runId);
    if (!run || run.cancelRequested || run.status !== "running") return false;
    const byId = identity.openalexId
      ? await ctx.db
          .query("organizations")
          .withIndex("by_workspace_openalex", (q) =>
            q.eq("workspaceId", run.workspaceId).eq("openalexId", identity.openalexId),
          )
          .first()
      : null;
    const match =
      byId ??
      (await allOrgs(ctx, run.workspaceId)).find(
        (o) => resolve(identityOf(o), identity).action === "same",
      );
    let id: Id<"organizations">;
    if (match) {
      id = match._id;
      // A curated type and relationship are never overwritten by what a registry reports.
      const keep = match.typeSource !== "registry" && typeSource === "registry";
      await ctx.db.patch(id, {
        ...identity,
        ...(keep
          ? {
              name: match.name,
              orgType: match.orgType,
              disposition: match.disposition,
              dispositionReason: match.dispositionReason,
            }
          : { typeSource }),
        sizeBand: sizeBand(identity.worksCount),
        updatedAt: Date.now(),
      });
    } else
      id = await ctx.db.insert("organizations", {
        workspaceId: run.workspaceId,
        ...identity,
        ...newOrgFields(Date.now()),
        typeSource,
        origin: run.kind === "snapshot" ? "snapshot" : "registry",
        sizeBand: sizeBand(identity.worksCount),
      });
    const org = (await ctx.db.get(id)) as Doc<"organizations">;
    await saveSources(ctx, org, sources);
    await reassess(ctx, id, run.kind);
    await ctx.db.patch(runId, {
      done: run.done + 1,
      added: run.added + (match ? 0 : 1),
      updated: run.updated + (match ? 1 : 0),
    });
    return true;
  },
});

export const progress = internalMutation({
  args: {
    runId: v.id("discoveryRuns"),
    total: v.optional(v.number()),
    queries: v.optional(v.array(v.string())),
    apiCalls: v.optional(v.number()),
    error: v.optional(v.string()),
    known: v.optional(v.number()),
    nextPage: v.optional(v.number()),
  },
  handler: async (ctx, { runId, error, known, ...patch }) => {
    const run = await ctx.db.get(runId);
    if (!run) return;
    await ctx.db.patch(runId, {
      ...patch,
      ...(known === undefined ? {} : { duplicates: known }),
      ...(error ? { errors: [...run.errors, error].slice(-20) } : {}),
    });
  },
});

export const knownIds = internalQuery({
  args: { runId: v.id("discoveryRuns") },
  handler: async (ctx, { runId }): Promise<string[]> => {
    const run = await ctx.db.get(runId);
    if (!run) return [];
    return (await allOrgs(ctx, run.workspaceId)).flatMap((o) => o.openalexId ?? []);
  },
});

/** Closes the run and queues look-alike organizations for a person to decide on. */
export const finish = internalMutation({
  args: { runId: v.id("discoveryRuns"), status: runStatus },
  handler: async (ctx, { runId, status }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "running") return;
    const orgs = (await allOrgs(ctx, run.workspaceId)).filter((o) => !o.duplicateOf);
    let queued = 0;
    for (let i = 0; i < orgs.length; i++)
      for (let j = i + 1; j < orgs.length; j++) {
        const a = orgs[i] as Doc<"organizations">;
        const b = orgs[j] as Doc<"organizations">;
        const r = resolve(identityOf(a), identityOf(b));
        if (r.action !== "review") continue;
        const seen = await ctx.db
          .query("mergeCandidates")
          .withIndex("by_pair", (q) => q.eq("a", a._id).eq("b", b._id))
          .first();
        if (seen) continue;
        await ctx.db.insert("mergeCandidates", {
          workspaceId: run.workspaceId,
          a: a._id,
          b: b._id,
          similarity: r.similarity,
          reason: r.reason,
          status: "open",
          decidedBy: null,
          at: Date.now(),
        });
        queued++;
      }
    await ctx.db.patch(runId, {
      status,
      finishedAt: Date.now(),
      ...(run.kind === "snapshot" ? { duplicates: queued } : {}),
    });
  },
});
