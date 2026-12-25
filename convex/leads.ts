import { v } from "convex/values";
import { TransientFetchError } from "../domain/sources/fetchBounded";
import {
  CREDITS_PER_ORG,
  explainFailure,
  getJob,
  type Job,
  parseLead,
  sampleResult,
  startJob,
} from "../domain/sources/sixtyfour";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  type ActionCtx,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { allOrgs } from "./ingest";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { warmthPerson, warmthSignal } from "./lib/validators";

const BATCH = 10;
const FRESH_MS = 30 * 86_400_000;
/** A check that hasn't finished by now is closed as failed, so it can't block the next one. */
const EXPIRY_MS = 20 * 60_000;
const MAX_TRIES = 3;

const live = () => Boolean(process.env.SIXTYFOUR_API_KEY);
const rowsOf = (ctx: QueryCtx, workspaceId: Id<"workspaces">) =>
  ctx.db
    .query("warmth")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(1000);

/** Shortlisted prospects first, then by ranking. Skips real results that are still fresh. */
async function nextBatch(ctx: QueryCtx, workspaceId: Id<"workspaces">, rows: Doc<"warmth">[]) {
  const seen = new Map(rows.map((r) => [r.organizationId, r]));
  const waiting = (o: Doc<"organizations">) => {
    const r = seen.get(o._id);
    if (r?.status !== "done") return true;
    // Samples are replaced once a key is set, and never replace a real result.
    if (r.sample) return live();
    return live() && Date.now() - (r.finishedAt ?? 0) > FRESH_MS;
  };
  return (await allOrgs(ctx, workspaceId))
    .filter((o) => !o.duplicateOf && o.disposition === "prospect" && waiting(o))
    .sort(
      (a, b) =>
        Number(b.shortlisted) - Number(a.shortlisted) ||
        (b.rankingScore ?? -1) - (a.rankingScore ?? -1),
    )
    .slice(0, BATCH);
}

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await rowsOf(ctx, workspaceId);
    const leads = [];
    for (const r of rows) {
      if (r.status !== "done" || (r.sample && live())) continue;
      const o = await ctx.db.get(r.organizationId);
      if (!o || o.duplicateOf) continue;
      leads.push({
        id: o._id,
        name: o.name,
        observedFit: o.observedFit,
        coverage: o.coverage,
        score: r.score,
        sample: r.sample,
        reasons: r.signals
          .filter((s) => s.status === "found" && s.key !== "people")
          .map((s) => s.key),
      });
    }
    leads.sort(
      (a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.observedFit ?? -1) - (a.observedFit ?? -1),
    );
    const next = (await nextBatch(ctx, workspaceId, rows)).length;
    const failed = rows.filter((r) => r.status === "failed");
    return {
      live: live(),
      checked: leads.length,
      leads: leads.slice(0, 10),
      running: rows.filter((r) => r.status === "running").length,
      failed: failed.length,
      error: failed.sort((a, b) => b.startedAt - a.startedAt)[0]?.error ?? null,
      next,
      credits: live() ? next * CREDITS_PER_ORG : 0,
    };
  },
});

export const get = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const row = await ctx.db
      .query("warmth")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .unique();
    return {
      live: live(),
      credits: live() ? CREDITS_PER_ORG : 0,
      row: row?.status === "done" && row.sample && live() ? null : row,
    };
  },
});

/** Checks one organization, or the next batch. Only one check runs at a time, so a double click can't pay twice. */
export const check = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.optional(v.id("organizations")) },
  handler: async (ctx, { workspaceId, organizationId }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["admin", "analyst"]);
    const rows = await rowsOf(ctx, workspaceId);
    if (rows.some((r) => r.status === "running")) fail("CONFLICT", "A check is already running.");
    const orgs = organizationId
      ? [assertOwned(await ctx.db.get(organizationId), workspaceId)]
      : await nextBatch(ctx, workspaceId, rows);
    if (!orgs.length) fail("CONFLICT", "Every prospect has a recent check.");
    const sample = !live();
    const now = Date.now();
    for (const [i, o] of orgs.entries()) {
      const old = rows.find((r) => r.organizationId === o._id);
      if (sample && old?.status === "done" && !old.sample)
        fail("CONFLICT", "Set SIXTYFOUR_API_KEY to refresh a real result.");
      if (old) await ctx.db.delete(old._id);
      const id = await ctx.db.insert("warmth", {
        workspaceId,
        organizationId: o._id,
        status: "running",
        sample,
        jobId: null,
        score: null,
        signals: [],
        people: [],
        error: null,
        startedAt: now,
        finishedAt: null,
      });
      await ctx.scheduler.runAfter(i * 500, internal.leads.start, { id, tries: 1 });
      await ctx.scheduler.runAfter(EXPIRY_MS, internal.leads.finish, {
        id,
        error: "The check took too long and was stopped. It may have used credits.",
      });
    }
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "leads.checked",
      organizationId ?? "batch",
      `${orgs.length} organizations, ${sample ? "sample data" : `up to ${orgs.length * CREDITS_PER_ORG} credits`}`,
    );
    return orgs.length;
  },
});

export const pending = internalQuery({
  args: { id: v.id("warmth") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    const org = row?.status === "running" ? await ctx.db.get(row.organizationId) : null;
    if (!row || !org) return null;
    return {
      sample: row.sample,
      jobId: row.jobId,
      company: {
        name: org.name,
        website: org.website,
        location: [org.city, org.country].filter(Boolean).join(", ") || null,
      },
    };
  },
});

export const saveJob = internalMutation({
  args: { id: v.id("warmth"), jobId: v.string() },
  handler: async (ctx, { id, jobId }) => {
    if ((await ctx.db.get(id))?.status === "running") await ctx.db.patch(id, { jobId });
  },
});

export const finish = internalMutation({
  args: {
    id: v.id("warmth"),
    error: v.optional(v.string()),
    lead: v.optional(
      v.object({
        score: v.union(v.number(), v.null()),
        signals: v.array(warmthSignal),
        people: v.array(warmthPerson),
      }),
    ),
  },
  handler: async (ctx, { id, error, lead }) => {
    if ((await ctx.db.get(id))?.status !== "running") return;
    await ctx.db.patch(id, {
      ...lead,
      status: lead ? "done" : "failed",
      error: lead ? null : (error ?? "The check failed."),
      finishedAt: Date.now(),
    });
  },
});

async function settle(ctx: ActionCtx, id: Id<"warmth">, job: Job) {
  if (job.status === "queued" || job.status === "running") {
    const seconds = Math.min(60, Math.max(2, job.next_poll_after ?? 5));
    await ctx.scheduler.runAfter(seconds * 1000, internal.leads.poll, { id });
  } else if (job.status === "succeeded" && job.result)
    await ctx.runMutation(internal.leads.finish, { id, lead: parseLead(job.result, Date.now()) });
  else
    await ctx.runMutation(internal.leads.finish, {
      id,
      error: "Sixtyfour could not finish this check.",
    });
}

export const start = internalAction({
  args: { id: v.id("warmth"), tries: v.number() },
  handler: async (ctx, { id, tries }) => {
    const row = await ctx.runQuery(internal.leads.pending, { id });
    if (!row) return;
    try {
      if (row.sample) {
        const lead = parseLead(sampleResult(row.company.name, Date.now()), Date.now());
        await ctx.runMutation(internal.leads.finish, { id, lead });
        return;
      }
      const job = await startJob(row.company, process.env.SIXTYFOUR_API_KEY ?? "", id);
      await ctx.runMutation(internal.leads.saveJob, { id, jobId: job.job_id });
      await settle(ctx, id, job);
    } catch (e) {
      // The row id is the idempotency key, so trying again can't start a second paid job.
      if (e instanceof TransientFetchError && tries < MAX_TRIES)
        await ctx.scheduler.runAfter(tries * 5000, internal.leads.start, { id, tries: tries + 1 });
      else await ctx.runMutation(internal.leads.finish, { id, error: explainFailure(e) });
    }
  },
});

/** Stops when the job ends or the check expires. */
export const poll = internalAction({
  args: { id: v.id("warmth") },
  handler: async (ctx, { id }) => {
    const row = await ctx.runQuery(internal.leads.pending, { id });
    if (!row?.jobId) return;
    try {
      await settle(ctx, id, await getJob(row.jobId, process.env.SIXTYFOUR_API_KEY ?? ""));
    } catch (e) {
      if (e instanceof TransientFetchError)
        await ctx.scheduler.runAfter(15_000, internal.leads.poll, { id });
      else await ctx.runMutation(internal.leads.finish, { id, error: explainFailure(e) });
    }
  },
});
