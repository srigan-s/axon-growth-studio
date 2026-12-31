import type { WithoutSystemFields } from "convex/server";
import { compareValues, type Value } from "convex/values";
import { fitFacts, fromAi } from "../../domain/ai";
import { CAPABILITIES } from "../../domain/capabilities";
import type { ExtractedClaim } from "../../domain/extraction";
import { buildProfile, PIPELINE_VERSION, type Profile, sourceKey } from "../../domain/profile";
import { combine, DEFAULT_WEIGHTS } from "../../domain/scoring";
import { topicWorksUrl } from "../../domain/sources/openalex";
import type { RawSource } from "../../domain/sources/types";
import type { Candidate } from "../../domain/strategy";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export const WORKS_FROM = "2021-01-01";
export const MAX_SOURCES = 90;
const today = () => new Date().toISOString().slice(0, 10);
/** Compares values, not text: the database returns the fields of an object in its own order. */
export const same = (a: unknown, b: unknown) => compareValues(a as Value, b as Value) === 0;

/** Total research output. It says how much an organization publishes, not how many people it employs. */
export const sizeBand = (worksCount: number | null): string | null =>
  worksCount === null ? null : worksCount < 100 ? "small" : worksCount <= 2000 ? "medium" : "large";

export const newOrgFields = (now: number) => ({
  focus: [],
  modalities: [],
  therapeuticAreas: [],
  tools: [],
  stages: [],
  dims: [],
  observedFit: null,
  coverage: 0,
  rankingScore: null,
  matchCount: 0,
  sourceCount: 0,
  shortlisted: false,
  stage: "discovered" as const,
  owner: null,
  nextAction: null,
  followUpDate: null,
  researchStatus: "none" as const,
  createdAt: now,
  updatedAt: now,
});

export async function loadCapabilities(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const rows = await ctx.db
    .query("capabilities")
    .withIndex("by_workspace_key", (q) => q.eq("workspaceId", workspaceId))
    .take(100);
  return rows.length ? rows.filter((c) => c.enabled) : CAPABILITIES;
}

export const orgSources = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("sources")
    .withIndex("by_org_key", (q) => q.eq("organizationId", organizationId))
    .take(200);

/** Papers read to work out its teams and to pick a demo. A message may link to these as well as to the stored sources. */
export async function otherPapers(ctx: QueryCtx, organizationId: Id<"organizations">) {
  const teams = await ctx.db
    .query("teamMaps")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();
  const demos = await ctx.db
    .query("demoChecks")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();
  return [
    ...(teams?.found?.teams ?? []),
    ...(demos?.found?.papers ?? []),
    ...(demos?.agent?.picks ?? []),
  ].map((p) => p.url);
}

export async function profileOf(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  extra: ExtractedClaim[] = [],
  /** Claims a model proposed earlier that it now turns down. */
  refused: ReadonlySet<string> = new Set(),
): Promise<Profile> {
  const sources = await orgSources(ctx, org._id);
  // Model-found claims are kept between runs, but always re-checked against the source as stored now.
  const stored = (
    await ctx.db
      .query("claims")
      .withIndex("by_org", (q) => q.eq("organizationId", org._id))
      .take(2000)
  ).filter((c) => fromAi(c.extractor) && !refused.has(c.ref));
  return buildProfile({
    name: org.name,
    topicWorks: org.topicWorks,
    topicWorksUrl: org.openalexId ? topicWorksUrl(org.openalexId, WORKS_FROM) : null,
    sources,
    capabilities: await loadCapabilities(ctx, org.workspaceId),
    asOf: today(),
    extraClaims: [...extra, ...stored],
  });
}

/** Adds or refreshes sources by provider ID. A full text replaces a stored excerpt, never the reverse. */
export async function saveSources(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  incoming: RawSource[],
): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  const existing = new Map((await orgSources(ctx, org._id)).map((s) => [s.key, s]));
  for (const s of incoming) {
    const key = sourceKey(s);
    const old = existing.get(key);
    const row: WithoutSystemFields<Doc<"sources">> = {
      ...s,
      workspaceId: org.workspaceId,
      organizationId: org._id,
      key,
      retrievedAt: Date.now(),
    };
    if (old) {
      if ("excerpted" in s && s.excerpted && !old.excerpted) continue;
      await ctx.db.replace(old._id, row);
      updated++;
    } else if (existing.size + added < MAX_SOURCES) {
      await ctx.db.insert("sources", row);
      added++;
    }
  }
  return { added, updated };
}

export async function writeClaims(ctx: MutationCtx, org: Doc<"organizations">, p: Profile) {
  const old = await ctx.db
    .query("claims")
    .withIndex("by_org", (q) => q.eq("organizationId", org._id))
    .take(2000);
  for (const c of old) await ctx.db.delete(c._id);
  for (const { verdict, ...c } of p.claims)
    await ctx.db.insert("claims", {
      workspaceId: org.workspaceId,
      organizationId: org._id,
      sourceId: c.sourceId,
      claimType: c.claimType,
      claimKey: c.claimKey,
      statement: c.statement,
      excerpt: c.excerpt,
      classification: c.classification,
      confidence: c.confidence,
      polarity: c.polarity,
      extractor: c.extractor,
      ref: c.ref,
      status: verdict.status,
      reason: verdict.reason ?? null,
      checks: verdict.checks.map(({ name, passed, note }) => ({ name, passed, note })),
    });
}

export const latestAssessment = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("assessments")
    .withIndex("by_org_version", (q) => q.eq("organizationId", organizationId))
    .order("desc")
    .first();

export const factsOf = (org: Doc<"organizations">, p: Profile) =>
  fitFacts(org.name, combine(p.dimensions, DEFAULT_WEIGHTS, org.disposition), p.dimensions);

/** Same evidence and same algorithm means the same assessment, so nothing new is written but the note. */
export async function writeAssessment(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  p: Profile,
  trigger: string,
  note: Doc<"assessments">["note"] | null = null,
) {
  const now = Date.now();
  const last = await latestAssessment(ctx, org._id);
  const fit = combine(p.dimensions, DEFAULT_WEIGHTS, org.disposition);
  const unchanged =
    last &&
    last.inputHash === p.inputHash &&
    last.pipelineVersion === PIPELINE_VERSION &&
    last.rankingScore === fit.rankingScore &&
    same(last.matches, p.matches);
  if (unchanged) await ctx.db.patch(last._id, { checkedAt: now, ...(note ? { note } : {}) });
  else
    await ctx.db.insert("assessments", {
      workspaceId: org.workspaceId,
      organizationId: org._id,
      version: (last?.version ?? 0) + 1,
      trigger,
      pipelineVersion: PIPELINE_VERSION,
      inputHash: p.inputHash,
      dimensions: p.dimensions,
      matches: p.matches,
      ...fit,
      ...(note ? { note } : {}),
      at: now,
      checkedAt: now,
    });
  await ctx.db.patch(org._id, {
    ...fit,
    focus: p.focus,
    modalities: p.modalities,
    therapeuticAreas: p.therapeuticAreas,
    tools: p.tools,
    stages: p.stages,
    dims: p.dimensions.map(({ dimension, score }) => ({ dimension, score })),
    matchCount: p.matches.length,
    sourceCount: (await orgSources(ctx, org._id)).length,
    updatedAt: now,
  });
  return { ...fit, changed: !unchanged };
}

export async function reassess(ctx: MutationCtx, id: Id<"organizations">, trigger: string) {
  const org = await ctx.db.get(id);
  if (!org) throw new Error("Organization not found");
  const p = await profileOf(ctx, org);
  await writeClaims(ctx, org, p);
  return writeAssessment(ctx, org, p, trigger);
}

export const toCandidate = (o: Doc<"organizations">): Candidate => ({
  id: o._id,
  name: o.name,
  orgType: o.orgType,
  country: o.country,
  sizeBand: o.sizeBand,
  disposition: o.disposition,
  topicWorks: o.topicWorks,
  focus: o.focus,
  modalities: o.modalities,
  therapeuticAreas: o.therapeuticAreas,
  tools: o.tools,
  stages: o.stages,
  dimensions: o.dims,
  matchCount: o.matchCount,
});
