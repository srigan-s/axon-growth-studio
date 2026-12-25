import { type AttributionSubject, classifyAttribution } from "./attribution";
import { type Assessor, QUALIFYING_ATTRIBUTIONS } from "./evidence";
import { normalizeUrl } from "./validate";
import type { VerificationOutcome } from "./verification";

export type CheckKey = string;
export const checkKey = (findingId: string, url: string): CheckKey =>
  `${findingId}|${normalizeUrl(url) ?? url}`;

const RANK: VerificationOutcome[] = [
  "verified",
  "excerpt_not_found",
  "unsupported_format",
  "page_not_retrieved",
  "not_checked",
];

/** Builds the assessor used by scoring: deterministic attribution plus recorded verification outcomes. */
export function makeAssessor(
  subject: AttributionSubject,
  checks: ReadonlyMap<CheckKey, VerificationOutcome>,
): Assessor {
  return (f) => {
    let best: { outcome: VerificationOutcome; url: string | null } = {
      outcome: "not_checked",
      url: null,
    };
    for (const s of f.sources) {
      const outcome = checks.get(checkKey(f.id, s.url)) ?? "not_checked";
      if (RANK.indexOf(outcome) < RANK.indexOf(best.outcome)) best = { outcome, url: s.url };
    }
    const attribution = classifyAttribution(f, subject);
    // A qualifying label must rest on a source whose excerpt was verified in the fetched page: the model
    // cannot establish "this is about the ACO" from an unverified excerpt, a title or its own statement.
    if (
      attribution.evidence !== undefined &&
      QUALIFYING_ATTRIBUTIONS.includes(attribution.attribution)
    ) {
      const corroborated = attribution.evidence.some(
        (h) => checks.get(checkKey(f.id, h.url)) === "verified",
      );
      return { attribution: { ...attribution, corroborated }, verification: best };
    }
    return { attribution, verification: best };
  };
}
