import { v } from "convex/values";
import { domainOf, resolve } from "../domain/entity";
import { checkDraft } from "../domain/outreach";
import { publicHosts } from "../domain/sources/website";
import { HUMAN_ONLY_STAGES } from "../domain/stages";
import { ORG_TYPES } from "../domain/taxonomy";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { allOrgs } from "./ingest";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import {
  latestAssessment,
  newOrgFields,
  orgSources,
  otherPapers,
  reassess,
  saveSources,
} from "./lib/evidence";
import { orgOpportunities } from "./lib/solutions";
import { advanceStage, moveStage } from "./lib/stages";
import { stage, text } from "./lib/validators";

const editors = ["admin", "analyst"] as const;
const orgArgs = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };

/** Compact rows for the whole directory, so filtering and sorting stay instant in the browser. */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    return (await allOrgs(ctx, workspaceId))
      .filter((o) => !o.duplicateOf)
      .map(
        ({ workspaceId: _w, aliases: _a, rorId: _r, dispositionReason: _d, _creationTime, ...o }) =>
          o,
      );
  },
});

export const get = query({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const sources = await orgSources(ctx, organizationId);
    const urls = [...sources.map((s) => s.url), ...(await otherPapers(ctx, organizationId))];
    const of = <
      T extends
        | "claims"
        | "contacts"
        | "outreachDrafts"
        | "researchRuns"
        | "pipelineEvents"
        | "notes",
    >(
      table: T,
    ) =>
      ctx.db
        .query(table)
        .withIndex("by_org", (q) =>
          // biome-ignore lint/suspicious/noExplicitAny: every listed table has organizationId first in by_org
          (q as any).eq("organizationId", organizationId),
        )
        .order("desc")
        .take(500) as Promise<Doc<T>[]>;
    const history = await ctx.db
      .query("assessments")
      .withIndex("by_org_version", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .take(20);
    const proposals = await ctx.db
      .query("proposals")
      .withIndex("by_org_version", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .take(20);
    const drafts = await of("outreachDrafts");
    const researchRuns = (await of("researchRuns")).slice(0, 10);
    const approvals = [];
    for (const d of drafts)
      approvals.push(
        ...(await ctx.db
          .query("approvals")
          .withIndex("by_draft", (q) => q.eq("draftId", d._id))
          .take(20)),
      );
    return {
      org,
      canonical: org.duplicateOf ? ((await ctx.db.get(org.duplicateOf))?.name ?? null) : null,
      assessment: await latestAssessment(ctx, organizationId),
      history: history.map(({ version, observedFit, coverage, rankingScore, at, trigger }) => ({
        version,
        observedFit,
        coverage,
        rankingScore,
        at,
        trigger,
      })),
      claims: await of("claims"),
      sources: sources.map(({ content: _c, ...s }) => s),
      contacts: (await of("contacts")).sort((a, b) => b.priority - a.priority),
      opportunities: await orgOpportunities(ctx, organizationId),
      proposal: proposals[0] ?? null,
      proposalVersions: proposals.map(({ version, origin, at }) => ({ version, origin, at })),
      drafts: drafts.map((d) => ({ ...d, issues: checkDraft(d, urls) })),
      approvals: approvals.sort((a, b) => b.at - a.at),
      researchRuns,
      events: await of("pipelineEvents"),
      notes: await of("notes"),
    };
  },
});

export const setShortlisted = mutation({
  args: { ...orgArgs, shortlisted: v.boolean() },
  handler: async (ctx, { workspaceId, organizationId, shortlisted }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    await ctx.db.patch(organizationId, { shortlisted, updatedAt: Date.now() });
    if (shortlisted) await advanceStage(ctx, org, "shortlisted", identity.tokenIdentifier);
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      shortlisted ? "shortlist.added" : "shortlist.removed",
      organizationId,
    );
  },
});

/** For organizations without a registry record. Starts with no evidence, so every dimension is unknown. */
export const add = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    website: v.string(),
    orgType: v.string(),
  },
  handler: async (ctx, { workspaceId, ...input }): Promise<Id<"organizations">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const name = input.name.trim();
    const domain = domainOf(input.website.trim());
    if (name.length < 2 || name.length > 160)
      fail("INVALID_INPUT", "Enter a name of 2 to 160 characters.");
    if (!domain || !publicHosts(domain))
      fail("INVALID_INPUT", "Enter the organization's public website, such as example.com.");
    if (!(input.orgType in ORG_TYPES)) fail("INVALID_INPUT", "Choose an organization type.");
    const candidate = {
      name,
      aliases: [],
      domain,
      openalexId: null,
      rorId: null,
      country: null,
    };
    for (const o of await allOrgs(ctx, workspaceId))
      if (resolve(o, candidate).action !== "distinct")
        fail("CONFLICT", `This looks like ${o.name}, which is already in the directory.`);
    const id = await ctx.db.insert("organizations", {
      workspaceId,
      ...candidate,
      orgType: input.orgType,
      disposition: "prospect",
      dispositionReason: null,
      website: `https://${domain}/`,
      city: null,
      worksCount: null,
      topicWorks: null,
      ...newOrgFields(Date.now()),
      typeSource: "manual",
      origin: "manual",
      sizeBand: null,
    });
    await reassess(ctx, id, "manual");
    await audit(ctx, workspaceId, identity.tokenIdentifier, "organization.added", id, name);
    return id;
  },
});

export const updateTracking = mutation({
  args: { ...orgArgs, owner: text, nextAction: text, followUpDate: text },
  handler: async (ctx, { workspaceId, organizationId, ...input }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const clean = (s: string | null, max: number) => s?.trim().slice(0, max) || null;
    const followUpDate = clean(input.followUpDate, 10);
    if (followUpDate && !/^\d{4}-\d{2}-\d{2}$/.test(followUpDate))
      fail("INVALID_INPUT", "Enter the follow-up date as YYYY-MM-DD.");
    await ctx.db.patch(organizationId, {
      owner: clean(input.owner, 80),
      nextAction: clean(input.nextAction, 240),
      followUpDate,
      updatedAt: Date.now(),
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "tracking.updated", organizationId);
  },
});

export const setStage = mutation({
  args: { ...orgArgs, stage, note: text },
  handler: async (ctx, { workspaceId, organizationId, stage: to, note }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (to === "outreach_approved") {
      const drafts = await ctx.db
        .query("outreachDrafts")
        .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
        .take(200);
      if (!drafts.some((d) => d.status === "approved" || d.status === "exported"))
        fail("CONFLICT", "Approve an outreach draft first. That sets this stage for you.");
    }
    await moveStage(ctx, org, to, identity.tokenIdentifier, note?.trim().slice(0, 500) || null);
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "stage.changed",
      organizationId,
      `${org.stage} to ${to}${HUMAN_ONLY_STAGES.includes(to) ? " (recorded by a person)" : ""}`,
    );
  },
});

export const addNote = mutation({
  args: { ...orgArgs, body: v.string() },
  handler: async (ctx, { workspaceId, organizationId, body }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const clean = body.trim();
    if (!clean || clean.length > 4000) fail("INVALID_INPUT", "A note needs 1 to 4,000 characters.");
    await ctx.db.insert("notes", {
      workspaceId,
      organizationId,
      body: clean,
      actor: identity.tokenIdentifier,
      at: Date.now(),
    });
  },
});

export const mergeCandidates = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("mergeCandidates")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", workspaceId).eq("status", "open"),
      )
      .take(200);
    const brief = async (id: Id<"organizations">) => {
      const o = await ctx.db.get(id);
      return o && !o.duplicateOf
        ? { id, name: o.name, country: o.country, domain: o.domain, sourceCount: o.sourceCount }
        : null;
    };
    const out = [];
    for (const r of rows) {
      const [a, b] = [await brief(r.a), await brief(r.b)];
      if (a && b) out.push({ _id: r._id, similarity: r.similarity, reason: r.reason, a, b });
    }
    return out;
  },
});

/** Merging keeps the other record but hides it, and copies its evidence onto the one that stays. */
export const decideMerge = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    candidateId: v.id("mergeCandidates"),
    keep: v.union(v.id("organizations"), v.null()),
  },
  handler: async (ctx, { workspaceId, candidateId, keep }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const c = assertOwned(await ctx.db.get(candidateId), workspaceId);
    if (c.status !== "open") fail("CONFLICT", "This pair has already been decided.");
    if (keep) {
      if (keep !== c.a && keep !== c.b)
        fail("INVALID_INPUT", "Choose one of the two organizations.");
      const target = assertOwned(await ctx.db.get(keep), workspaceId);
      const other = assertOwned(await ctx.db.get(keep === c.a ? c.b : c.a), workspaceId);
      if (target.duplicateOf || other.duplicateOf)
        fail("CONFLICT", "One of these was already merged.");
      if (other.researchStatus === "running" || target.researchStatus === "running")
        fail("CONFLICT", "Wait for research to finish first.");
      const sources = (await orgSources(ctx, other._id)).map(
        ({ _id, _creationTime, workspaceId: _w, organizationId: _o, key, retrievedAt, ...s }) => s,
      );
      await saveSources(ctx, target, sources);
      await ctx.db.patch(target._id, {
        aliases: [...new Set([...target.aliases, other.name, ...other.aliases])].slice(0, 20),
      });
      await ctx.db.patch(other._id, { duplicateOf: target._id, shortlisted: false });
      await reassess(ctx, target._id, "merge");
    }
    await ctx.db.patch(candidateId, {
      status: keep ? "merged" : "distinct",
      decidedBy: identity.tokenIdentifier,
      at: Date.now(),
    });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      keep ? "organization.merged" : "organization.kept_separate",
      candidateId,
    );
  },
});
