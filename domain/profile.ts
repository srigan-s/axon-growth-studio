import { EXTRACTOR, type ExtractedClaim, extractClaims, type SourceDoc } from "./extraction";
import { type Capability, MATCH_VERSION, type Match, matchCapabilities } from "./matching";
import {
  assessDimensions,
  combine,
  DEFAULT_WEIGHTS,
  type DimensionResult,
  type FitScore,
  inputHash,
  SCORING_VERSION,
} from "./scoring";
import type { RawSource } from "./sources/types";
import { VERIFIER_VERSION, type Verdict, verifyClaim } from "./verification";

export const PIPELINE_VERSION = [EXTRACTOR, VERIFIER_VERSION, SCORING_VERSION, MATCH_VERSION].join(
  " / ",
);

/** Stable across reloads, so citations survive a database rebuild. */
export const sourceKey = (s: Pick<RawSource, "provider" | "externalId">) =>
  `${s.provider}:${s.externalId}`;
export const claimRef = (c: Pick<ExtractedClaim, "sourceId" | "claimType" | "claimKey">) =>
  `${c.sourceId}#${c.claimType}.${c.claimKey}`;

export const toDoc = (s: RawSource): SourceDoc => ({
  id: sourceKey(s),
  sourceType: s.sourceType,
  title: s.title,
  content: s.content,
  url: s.url,
  publishedAt: s.publishedAt,
  attribution: s.attribution,
});

/** The same paper can arrive from OpenAlex and Europe PMC. The first copy wins. */
export function dedupeSources(sources: RawSource[]): { unique: RawSource[]; duplicates: number } {
  const seen = new Set<string>();
  const unique = sources.filter((s) => {
    const keys = [sourceKey(s), s.url.toLowerCase()];
    if (s.sourceType === "publication")
      keys.push(`title:${s.title.toLowerCase().replace(/[^a-z0-9]+/g, "")}`);
    if (keys.some((k) => seen.has(k))) return false;
    for (const k of keys) seen.add(k);
    return true;
  });
  return { unique, duplicates: sources.length - unique.length };
}

export type VerifiedClaim = ExtractedClaim & { ref: string; verdict: Verdict };
export type Profile = {
  claims: VerifiedClaim[];
  dimensions: DimensionResult[];
  fit: FitScore;
  matches: Match[];
  inputHash: string;
  focus: string[];
  modalities: string[];
  therapeuticAreas: string[];
  tools: string[];
  stages: string[];
};

/** Everything derived from stored sources, in one pure step: extract, verify, score, match. */
export async function buildProfile(input: {
  name: string;
  topicWorks: number | null;
  topicWorksUrl: string | null;
  sources: RawSource[];
  capabilities: Capability[];
  asOf: string;
  extraClaims?: ExtractedClaim[];
}): Promise<Profile> {
  const now = new Date(`${input.asOf}T00:00:00Z`);
  const docs = new Map(input.sources.map((s) => [sourceKey(s), toDoc(s)]));
  const claims: VerifiedClaim[] = [];
  const seen = new Set<string>();
  const lexical = [...docs.values()].flatMap((d) => extractClaims(d, input.name));
  for (const c of [...lexical, ...(input.extraClaims ?? [])]) {
    const ref = claimRef(c);
    if (seen.has(ref)) continue;
    seen.add(ref);
    claims.push({ ...c, ref, verdict: verifyClaim(c, docs.get(c.sourceId), now) });
  }
  const eligible = claims.filter((c) => c.verdict.status === "eligible");
  const scoringClaims = eligible.map((c) => {
    const d = docs.get(c.sourceId);
    return {
      id: c.ref,
      sourceId: c.sourceId,
      claimType: c.claimType,
      claimKey: c.claimKey,
      confidence: c.confidence,
      polarity: c.polarity,
      url: d?.url ?? "",
      publishedAt: d?.publishedAt ?? null,
    };
  });
  const of = (type: RawSource["sourceType"]) => input.sources.filter((s) => s.sourceType === type);
  const scoring = {
    topicWorks: input.topicWorks,
    topicWorksUrl: input.topicWorksUrl,
    claims: scoringClaims,
    grants: of("grant").map((s) => ({
      id: sourceKey(s),
      url: s.url,
      awardUsd: s.awardUsd ?? null,
      startsOn: s.startsOn ?? null,
      active: s.active ?? false,
    })),
    trials: of("trial").map((s) => ({ id: sourceKey(s), url: s.url, active: s.active ?? false })),
    asOf: input.asOf,
  };
  const dimensions = assessDimensions(scoring);
  const keys = (type: string) =>
    [
      ...new Set(
        eligible
          .filter((c) => c.claimType === type && c.polarity === "supports")
          .map((c) => c.claimKey),
      ),
    ].sort();
  return {
    claims,
    dimensions,
    fit: combine(dimensions, DEFAULT_WEIGHTS),
    matches: matchCapabilities(
      input.capabilities.filter((c) => c.verificationStatus !== "not_documented"),
      eligible.map((c) => ({ ...c, id: c.ref })),
    ),
    inputHash: await inputHash(scoring),
    focus: keys("workflow"),
    modalities: keys("modality"),
    therapeuticAreas: keys("therapeutic_area"),
    tools: keys("tool"),
    stages: [
      ...new Set(
        of("trial")
          .filter((s) => s.active && s.phase)
          .map((s) => s.phase as string),
      ),
    ].sort(),
  };
}
