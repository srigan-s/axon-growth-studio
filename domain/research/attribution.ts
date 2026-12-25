import type { Finding } from "./types";

/**
 * Who a piece of evidence is actually about. Only `direct` and `participant` evidence may qualify the
 * target MSSP ACO; the rest is shown, labelled, and never scored.
 */
export const ATTRIBUTIONS = [
  "direct",
  "participant",
  "parent_affiliate",
  "context",
  "unresolved",
] as const;
export type Attribution = (typeof ATTRIBUTIONS)[number];

export const ATTRIBUTION_LABEL: Record<Attribution, string> = {
  direct: "Direct: this ACO",
  participant: "Verified participant organization",
  parent_affiliate: "Parent or affiliated organization",
  context: "Industry or regulatory context",
  unresolved: "Unresolved attribution",
};

export type AttributionSubject = {
  externalId: string;
  name: string;
  /** Legal names from the CMS participants file for this ACO. */
  participantNames: readonly string[];
};

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const SUFFIX = new Set([
  "llc",
  "inc",
  "lp",
  "llp",
  "pc",
  "corp",
  "co",
  "the",
  "of",
  "and",
  "aco",
  "accountable",
  "care",
  "organization",
  "holding",
  "holdings",
  "mssp",
  "network",
]);

/** "Mass General Brigham ACO, LLC" -> "mass general brigham". */
const nameCore = (name: string): string =>
  norm(name)
    .split(" ")
    .filter((t) => t && !SUFFIX.has(t))
    .join(" ");
/** First two significant tokens: the brand that a parent system shares with its ACO. */
const brandRoot = (name: string): string => nameCore(name).split(" ").slice(0, 2).join(" ");

const OTHER_PROGRAM = /\b(medicaid|medicare advantage|commercial|health plan|payer|insurance)\b/;
const MSSP_MENTION = /\b(mssp|shared savings)\b/;
const NEGATED_MSSP =
  /\b(not|isn t|is not|rather than|instead of|separate from|distinct from)\b[^.]{0,40}\b(mssp|shared savings)\b/;
const NO_FINDING = /\b(found no|no evidence|not found|no public)\b/;
const CONTEXT_PATTERN =
  /\b(all|every|participating|most|nationwide|industry wide)\s+(acos?|organizations|programs)\b|\bmssp saved\b|\bcms (reported|proposed|finalized)\b|\bnational(ly)?\b/;

/** A cited source that names the ACO, its ID or a participant, and whether the match came from its URL or its excerpt. */
export type AttributionHit = { url: string; via: "url" | "excerpt" };

export type AttributionResult = {
  attribution: Attribution;
  basis: string;
  /** For direct and participant results: the sources that carry the name. Titles are never evidence. */
  evidence?: AttributionHit[];
  /**
   * Set by the assessor, not the classifier: false when a qualifying label rests on a source whose
   * excerpt was not verified in the fetched page. An uncorroborated label never makes a fact eligible.
   */
  corroborated?: boolean;
};

/**
 * Deterministic attribution. A model-supplied label can only make the result MORE conservative; it
 * never promotes evidence. Name matching is conservative: a source URL slug counts as naming the ACO.
 */
export function classifyAttribution(
  f: Pick<Finding, "statement" | "sources"> & { attribution?: Attribution | undefined },
  subject: AttributionSubject,
): AttributionResult {
  const evidenceText = norm(
    [f.statement, ...f.sources.flatMap((s) => [s.title, s.url, s.excerpt])].join(" "),
  );
  const core = nameCore(subject.name);
  // The full ACO name (including its "ACO" suffix) is the only name match that proves the ACO itself:
  // a bare brand such as "Mass General Brigham" is the parent system.
  const fullName = norm(subject.name)
    .replace(/\b(llc|inc|lp|llp)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const rawMentionsOtherProgram = OTHER_PROGRAM.test(evidenceText);
  const msspNonNegated = MSSP_MENTION.test(evidenceText) && !NEGATED_MSSP.test(norm(f.statement));
  const otherProgram = rawMentionsOtherProgram && !msspNonNegated;
  const negated = NEGATED_MSSP.test(norm(f.statement));
  let result: AttributionResult;
  const statementText = norm(f.statement);
  // Judge the claim, not the organization's own name ("National MSSP" is a name, not a scope).
  const claimText = fullName ? statementText.split(fullName).join(" ") : statementText;
  const programWide = CONTEXT_PATTERN.test(claimText) || NO_FINDING.test(claimText);
  // What qualifies a fact as being about this ACO or a listed participant must appear in a cited
  // source's URL or excerpt, never only in the model-written statement ("not specific to A1033" is a
  // disclaimer) and never only in the source TITLE, which is model-supplied and unverified. The
  // assessor additionally requires the naming source's excerpt to be verified in the fetched page.
  // The statement still decides demotion (other program, negation, program-wide scope) and labelling.
  const idPattern = new RegExp(`\\b${subject.externalId.toLowerCase()}\\b`);
  const sources = f.sources.map((s) => ({
    url: s.url,
    urlText: norm(s.url),
    excerptText: norm(s.excerpt),
  }));
  const hitsOf = (test: (text: string) => boolean): AttributionHit[] =>
    sources.flatMap((s) => [
      ...(test(s.urlText) ? [{ url: s.url, via: "url" as const }] : []),
      ...(test(s.excerptText) ? [{ url: s.url, via: "excerpt" as const }] : []),
    ]);
  const nameHits = fullName.length >= 6 ? hitsOf((t) => t.includes(fullName)) : [];
  const idHits = hitsOf((t) => idPattern.test(t));
  const participantMatch = subject.participantNames
    .map((p) => ({ name: p, core: nameCore(p) }))
    .filter((p) => p.core.length >= 8)
    .map((p) => ({ name: p.name, hits: hitsOf((t) => t.includes(p.core)) }))
    .find((p) => p.hits.length > 0);
  const names = nameHits.length > 0 && !programWide;
  const id = idHits.length > 0 && !programWide;
  const participant = participantMatch?.name;
  const sourceNamesSubject =
    nameHits.length > 0 || idHits.length > 0 || participantMatch !== undefined;
  // Display only: explains why a statement that names the ACO still did not qualify.
  const statementNamesSubject =
    !sourceNamesSubject &&
    ((fullName.length >= 6 && statementText.includes(fullName)) ||
      idPattern.test(statementText) ||
      subject.participantNames.some((p) => {
        const n = nameCore(p);
        return n.length >= 8 && statementText.includes(n);
      }));
  const brand = brandRoot(subject.name);
  const brandHit =
    (brand.length >= 6 && evidenceText.includes(brand)) ||
    (core.length >= 6 && evidenceText.includes(core));
  if ((names || id) && !otherProgram && !negated) {
    result = {
      attribution: "direct",
      basis: id
        ? "names the ACO ID in a source URL or excerpt"
        : "names the ACO in a source URL or excerpt",
      evidence: [...(id ? idHits : []), ...(names ? nameHits : [])],
    };
  } else if (participant && !otherProgram && !negated) {
    result = {
      attribution: "participant",
      basis: `names CMS-listed participant "${participant}" in a source URL or excerpt`,
      evidence: participantMatch?.hits ?? [],
    };
  } else if (names || id || brandHit) {
    result = {
      attribution: "parent_affiliate",
      basis:
        otherProgram || negated
          ? "names the organization but describes a different program (not MSSP)"
          : statementNamesSubject
            ? "the statement names the ACO or a participant but no cited source does"
            : "names the parent or affiliated organization, not this ACO",
    };
  } else if (CONTEXT_PATTERN.test(claimText)) {
    result = { attribution: "context", basis: "program-wide or regulatory statement" };
  } else {
    result = {
      attribution: "unresolved",
      basis: "does not name the ACO, a participant, or a related organization",
    };
  }
  // A model label may demote, never promote.
  const order: Attribution[] = [
    "direct",
    "participant",
    "parent_affiliate",
    "context",
    "unresolved",
  ];
  if (f.attribution && order.indexOf(f.attribution) > order.indexOf(result.attribution)) {
    return {
      attribution: f.attribution,
      basis: `${result.basis}; model labelled it more conservatively`,
    };
  }
  return result;
}
