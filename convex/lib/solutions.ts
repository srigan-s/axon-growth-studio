import {
  buildOpportunities,
  buildProposal,
  type Opportunity,
  type SourceInfo,
} from "../../domain/architect";
import { demoLine } from "../../domain/examples";
import { draftHash, draftOutreach, type OutreachKind } from "../../domain/outreach";
import type { Profile } from "../../domain/profile";
import { combine, DEFAULT_WEIGHTS } from "../../domain/scoring";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { demoMatches } from "./demos";
import { loadCapabilities, orgSources, profileOf } from "./evidence";

const sourceInfo = async (
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
): Promise<SourceInfo[]> =>
  (await orgSources(ctx, organizationId)).map(({ key, title, url, publishedAt }) => ({
    key,
    title,
    url,
    publishedAt,
  }));

export const orgOpportunities = async (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  (
    await ctx.db
      .query("opportunities")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .take(50)
  ).sort((a, b) => b.score - a.score);

/** Rebuilds opportunities from current evidence. A person's decision and value numbers survive. */
export async function writeOpportunities(ctx: MutationCtx, org: Doc<"organizations">, p: Profile) {
  const built = buildOpportunities({
    name: org.name,
    disposition: org.disposition,
    matches: p.matches,
    claims: p.claims,
    capabilities: await loadCapabilities(ctx, org.workspaceId),
  });
  const old = await orgOpportunities(ctx, org._id);
  const kept = new Map(old.map((o) => [o.capabilityKey, o]));
  for (const o of old) await ctx.db.delete(o._id);
  for (const o of built) {
    const was = kept.get(o.capabilityKey);
    await ctx.db.insert("opportunities", {
      ...o,
      workspaceId: org.workspaceId,
      organizationId: org._id,
      review: was?.review ?? "hypothesis",
      ...(was?.value ? { value: was.value } : {}),
      updatedAt: Date.now(),
    });
  }
  return built.length;
}

const strip = (o: Doc<"opportunities">): Opportunity => ({
  capabilityKey: o.capabilityKey,
  title: o.title,
  score: o.score,
  confidence: o.confidence,
  documentation: o.documentation,
  observed: o.observed,
  problem: o.problem,
  plausibility: o.plausibility,
  integration: o.integration,
  unknowns: o.unknowns,
  validate: o.validate,
});

/** Null when every opportunity was dismissed or none exist. */
export async function writeProposal(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  actor: string,
): Promise<Id<"proposals"> | null> {
  const opportunities = (await orgOpportunities(ctx, org._id))
    .filter((o) => o.review !== "dismissed")
    .map(strip);
  if (!opportunities.length) return null;
  const p = await profileOf(ctx, org);
  const built = buildProposal({
    org,
    opportunities,
    claims: p.claims,
    dimensions: p.dimensions,
    fit: combine(p.dimensions, DEFAULT_WEIGHTS, org.disposition),
    sources: await sourceInfo(ctx, org._id),
    capabilities: await loadCapabilities(ctx, org.workspaceId),
    profile: p,
  });
  const last = await latestProposal(ctx, org._id);
  // Research must not bury a person's edits, and unchanged evidence must not add versions.
  if (last && actor.startsWith("system:") && last.origin === "edited") return last._id;
  if (last && JSON.stringify(last.sections) === JSON.stringify(built.sections)) return last._id;
  return ctx.db.insert("proposals", {
    workspaceId: org.workspaceId,
    organizationId: org._id,
    version: (last?.version ?? 0) + 1,
    title: built.title,
    sections: built.sections,
    claimRefs: built.claimRefs,
    origin: "generated",
    createdBy: actor,
    at: Date.now(),
  });
}

export const latestProposal = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("proposals")
    .withIndex("by_org_version", (q) => q.eq("organizationId", organizationId))
    .order("desc")
    .first();

export async function writeDraft(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  opts: {
    kind: OutreachKind;
    recipient: string | null;
    capabilityKey: string | null;
    actor: string;
    /** Rewrites this draft in place, so a reviewer holding the old text is told it changed. */
    replace?: Id<"outreachDrafts"> | null;
  },
): Promise<Id<"outreachDrafts"> | null> {
  const opportunities = (await orgOpportunities(ctx, org._id)).filter(
    (o) => o.review !== "dismissed",
  );
  const chosen = opts.capabilityKey
    ? opportunities.find((o) => o.capabilityKey === opts.capabilityKey)
    : opportunities[0];
  if (!chosen) return null;
  const d = draftOutreach({
    kind: opts.kind,
    orgName: org.name,
    contactName: opts.recipient,
    opportunity: strip(chosen),
    sources: await sourceInfo(ctx, org._id),
    demo: demoLine(chosen.capabilityKey, await demoMatches(ctx, org._id)),
  });
  const row = {
    workspaceId: org.workspaceId,
    organizationId: org._id,
    kind: opts.kind,
    recipient: opts.recipient,
    ...d,
    capabilityKey: chosen.capabilityKey,
    status: "draft" as const,
    origin: "rules" as const,
    contentHash: await draftHash({ kind: opts.kind, recipient: opts.recipient, ...d }),
    reviewNote: null,
    createdBy: opts.actor,
    updatedAt: Date.now(),
  };
  if (opts.replace) {
    await ctx.db.patch(opts.replace, row);
    return opts.replace;
  }
  return ctx.db.insert("outreachDrafts", row);
}
