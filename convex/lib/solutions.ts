import {
  type Asked,
  messageAsk,
  parseMessage,
  parseQuestions,
  type Quote,
  questionsAsk,
} from "../../domain/ai";
import {
  buildOpportunities,
  buildProposal,
  type Opportunity,
  type SourceInfo,
} from "../../domain/architect";
import { demoLine, demoLineIn } from "../../domain/examples";
import { sha256Hex } from "../../domain/hash";
import { draftHash, draftOutreach, type OutreachKind } from "../../domain/outreach";
import type { Profile } from "../../domain/profile";
import { combine, DEFAULT_WEIGHTS } from "../../domain/scoring";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { audit } from "./auth";
import { demoMatches } from "./demos";
import { loadCapabilities, orgSources, profileOf, same } from "./evidence";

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

/** A model's answer, and the evidence it was given. */
export type Answer = { about: string; text: string | null; model: string };

const build = async (ctx: QueryCtx, org: Doc<"organizations">, p: Profile) =>
  buildOpportunities({
    name: org.name,
    disposition: org.disposition,
    matches: p.matches,
    claims: p.claims,
    capabilities: await loadCapabilities(ctx, org.workspaceId),
  });

/** Changes when the evidence behind a match does, so questions written for older evidence are dropped. */
const evidenceHash = (o: Opportunity) =>
  sha256Hex(JSON.stringify([o.capabilityKey, o.observed.map((x) => [x.ref, x.excerpt])]));

async function quotesOf(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  o: Opportunity,
): Promise<Quote[]> {
  const sources = new Map((await orgSources(ctx, organizationId)).map((s) => [s.key, s]));
  return o.observed.slice(0, 5).flatMap((x) => {
    const s = sources.get(x.sourceKey);
    return s ? [{ source: s.sourceType, title: s.title, quote: x.excerpt }] : [];
  });
}

/** Asks about the match that the message will use, unless its questions are already written. */
export async function questionsFor(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  p: Profile,
): Promise<Asked | null> {
  const old = new Map((await orgOpportunities(ctx, org._id)).map((o) => [o.capabilityKey, o]));
  const top = (await build(ctx, org, p))
    .sort((a, b) => b.score - a.score)
    .find((o) => old.get(o.capabilityKey)?.review !== "dismissed");
  if (!top) return null;
  const about = await evidenceHash(top);
  if (old.get(top.capabilityKey)?.written?.about === about) return null;
  return { about, ask: questionsAsk(org.name, top, await quotesOf(ctx, org._id, top)) };
}

/**
 * Rebuilds opportunities from current evidence. A person's decision and value numbers survive, and so do
 * a model's questions while the evidence they were written from is the same.
 */
export async function writeOpportunities(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  p: Profile,
  answer: Answer | null = null,
): Promise<{ matches: number; questions: number }> {
  const built = await build(ctx, org, p);
  let questions = 0;
  const old = await orgOpportunities(ctx, org._id);
  const kept = new Map(old.map((o) => [o.capabilityKey, o]));
  for (const o of old) await ctx.db.delete(o._id);
  for (const o of built) {
    const was = kept.get(o.capabilityKey);
    const about = await evidenceHash(o);
    let written = was?.written?.about === about ? was.written : null;
    if (answer?.about === about) {
      const asked = parseQuestions(answer.text, o, await quotesOf(ctx, org._id, o));
      questions = asked.length;
      if (asked.length) written = { about, model: answer.model, questions: asked };
    }
    await ctx.db.insert("opportunities", {
      ...o,
      validate: [...(written?.questions ?? []), ...o.validate],
      ...(written ? { written } : {}),
      workspaceId: org.workspaceId,
      organizationId: org._id,
      review: was?.review ?? "hypothesis",
      ...(was?.value ? { value: was.value } : {}),
      updatedAt: Date.now(),
    });
  }
  return { matches: built.length, questions };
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
  if (last && same(last.sections, built.sections)) return last._id;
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

type Message = { kind: OutreachKind; recipient: string | null; capabilityKey: string | null };

/** The message as the rules write it, and what a model needs to rewrite it. */
async function compose(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  { kind, recipient, capabilityKey }: Message,
  line?: string,
) {
  const opportunities = (await orgOpportunities(ctx, org._id)).filter(
    (o) => o.review !== "dismissed",
  );
  const chosen = capabilityKey
    ? opportunities.find((o) => o.capabilityKey === capabilityKey)
    : opportunities[0];
  if (!chosen) return null;
  const sources = await orgSources(ctx, org._id);
  const cited = sources.find((s) => s.key === chosen.observed[0]?.sourceKey);
  const demo = line ?? demoLine(chosen.capabilityKey, await demoMatches(ctx, org._id));
  const draft = draftOutreach({
    kind,
    orgName: org.name,
    contactName: recipient,
    opportunity: strip(chosen),
    sources,
    demo,
  });
  // Only the source the message links to, so work from another paper is never credited to this one.
  const quotes: Quote[] = cited
    ? [{ source: cited.sourceType, title: cited.title, quote: cited.content.slice(0, 3_000) }]
    : [];
  return {
    capabilityKey: chosen.capabilityKey,
    draft,
    demo,
    quotes,
    urls: sources.map((s) => s.url),
    hash: await draftHash({ kind, recipient, ...draft }),
  };
}

/** Null when there is nothing to write, or a model already rewrote exactly this message. */
export async function messageFor(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  message: Message,
  own: Doc<"outreachDrafts"> | null,
): Promise<Asked | null> {
  const c = await compose(ctx, org, message);
  if (!c || (own?.origin === "model" && own.basis === c.hash)) return null;
  return { about: c.hash, ask: messageAsk(org.name, c.draft, c.demo, c.quotes) };
}

export async function writeDraft(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  opts: Message & {
    actor: string;
    /** Rewrites this draft in place, so a reviewer holding the old text is told it changed. */
    replace?: Id<"outreachDrafts"> | null;
    answer?: Answer | null;
  },
): Promise<Id<"outreachDrafts"> | null> {
  const c = await compose(ctx, org, opts);
  if (!c) return null;
  const { draft, hash } = c;
  const written =
    opts.answer?.about === hash
      ? parseMessage(opts.answer.text, draft, c.demo, c.quotes, c.urls)
      : null;
  const old = opts.replace ? await ctx.db.get(opts.replace) : null;
  // A run without AI must not undo a rewrite that still fits the evidence.
  if (!written && old?.origin === "model" && old.basis === hash) return old._id;
  const text = written ?? { subject: draft.subject, body: draft.body };
  const row = {
    workspaceId: org.workspaceId,
    organizationId: org._id,
    kind: opts.kind,
    recipient: opts.recipient,
    ...text,
    claimRefs: draft.claimRefs,
    capabilityKey: c.capabilityKey,
    status: "draft" as const,
    origin: written ? ("model" as const) : ("rules" as const),
    basis: written ? hash : null,
    contentHash: await draftHash({ kind: opts.kind, recipient: opts.recipient, ...text }),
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

/**
 * Reading their papers takes longer than research, so a message can be written before the demo is picked.
 * This puts the current pick in the ones still waiting for a decision. A person's edits stay.
 */
export async function swapDemo(ctx: MutationCtx, org: Doc<"organizations">) {
  const drafts = await ctx.db
    .query("outreachDrafts")
    .withIndex("by_org", (q) => q.eq("organizationId", org._id))
    .collect();
  const matches = await demoMatches(ctx, org._id);
  for (const d of drafts) {
    const { kind, recipient, capabilityKey, subject } = d;
    const waiting = d.status === "draft" || d.status === "pending_review";
    if (!waiting || kind === "next_team" || d.origin === "edited") continue;
    const old = demoLineIn(d.body);
    const demo = demoLine(capabilityKey, matches);
    if (!old || !demo || old === demo) continue;
    const body = d.body.replace(old, demo);
    const basisWith = async (line: string) =>
      (await compose(ctx, org, { kind, recipient, capabilityKey }, line))?.hash;
    await ctx.db.patch(d._id, {
      body,
      contentHash: await draftHash({ kind, recipient, subject, body }),
      // Only the demo changed, so the next run has no reason to pay for this message again.
      ...(d.basis && d.basis === (await basisWith(old)) ? { basis: await basisWith(demo) } : {}),
      updatedAt: Date.now(),
    });
    await audit(ctx, org.workspaceId, "system:demo-agent", "outreach.demo_updated", d._id);
  }
}
