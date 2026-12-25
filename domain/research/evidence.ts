import type { Attribution, AttributionResult } from "./attribution";
import type { Finding, ResearchEvidence, ResearchResult } from "./types";
import { domainOf } from "./validate";
import type { VerificationOutcome } from "./verification";

export type Assessment = {
  attribution: AttributionResult;
  /** Best verification outcome across the finding's sources, with the URL that earned it. */
  verification: { outcome: VerificationOutcome; url: string | null };
};
export type Assessor = (f: Finding) => Assessment;

export const QUALIFYING_ATTRIBUTIONS: readonly Attribution[] = ["direct", "participant"];

/** Second-level label: advocatehealth.com and advocatehealth.org are the same publisher. */
export const publisherOf = (domain: string): string => {
  const parts = domain.split(".");
  return parts.length >= 2 ? (parts[parts.length - 2] ?? domain) : domain;
};

const tokens = (s: string): Set<string> =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((t) => t.length > 3),
  );
const jaccard = (a: Set<string>, b: Set<string>): number => {
  const inter = [...a].filter((t) => b.has(t)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : inter / union;
};

export function isEligible(f: Finding, a: Assessment): boolean {
  return (
    f.kind === "fact" &&
    f.confidence !== "low" &&
    QUALIFYING_ATTRIBUTIONS.includes(a.attribution.attribution) &&
    // The source that names the ACO must itself be verified (see makeAssessor); false means it was not.
    a.attribution.corroborated !== false &&
    a.verification.outcome === "verified"
  );
}

/**
 * Only eligible facts reach the scoring engine: a fact, medium or high confidence, about the target ACO
 * or a CMS-listed participant, whose supporting excerpt was verified in retrieved source content.
 * Independence: facts from the same publisher, or with near-duplicate wording, share a group, so the
 * same announcement republished elsewhere never counts as corroboration.
 */
export function evidenceFrom(
  runId: string,
  completedAt: string,
  result: ResearchResult,
  assess: Assessor,
): ResearchEvidence {
  const facts: ResearchEvidence["facts"] = [];
  const seen: { group: string; tokens: Set<string> }[] = [];
  for (const f of result.findings) {
    const a = assess(f);
    if (!isEligible(f, a)) continue;
    const src = f.sources.find((s) => s.url === a.verification.url) ?? f.sources[0];
    if (!src) continue;
    const domain = domainOf(src.url);
    const t = tokens(f.statement);
    const dup = seen.find((s) => jaccard(s.tokens, t) >= 0.5);
    const group = dup ? dup.group : publisherOf(domain);
    seen.push({ group, tokens: t });
    facts.push({
      id: f.id,
      topic: f.topic,
      signal: f.signal,
      ...(f.evidenceNature !== undefined ? { evidenceNature: f.evidenceNature } : {}),
      attribution: a.attribution.attribution === "direct" ? "direct" : "participant",
      statement: f.statement,
      evidenceDate: f.evidenceDate,
      domain,
      group,
      url: src.url,
    });
  }
  return { runId, completedAt, eligibleKey: facts.map((f) => f.id).join(","), facts };
}

export type FindingAssessment = Assessment & { eligible: boolean };

/** Per-finding attribution, verification and eligibility, for display and debugging. */
export function assessFindings(
  result: ResearchResult,
  assess: Assessor,
): Record<string, FindingAssessment> {
  const out: Record<string, FindingAssessment> = {};
  for (const f of result.findings) {
    const a = assess(f);
    out[f.id] = { ...a, eligible: isEligible(f, a) };
  }
  return out;
}
