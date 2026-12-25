import type { ExtractedClaim, SourceDoc } from "./extraction";

export interface Check {
  name: string;
  passed: boolean;
  note: string;
}
export interface Verdict {
  status: "eligible" | "rejected";
  checks: Check[];
  reason: string | null;
}
export const VERIFIER_VERSION = "verify-1.0";
const MAX_AGE_YEARS = 6;

/** Phrases that address a model rather than a reader. Pages containing them are quarantined, not obeyed. */
const INJECTION = [
  /\b(?:ignore|disregard|forget)\b.{0,30}\b(?:previous|prior|above|earlier|all|your)\b.{0,30}\b(?:instructions?|prompts?|rules?|context)\b/i,
  /\b(?:system|developer) prompt\b/i,
  /\byou are (?:now )?(?:an?|the) (?:AI|assistant|language model|helpful)\b/i,
  /<\/?(?:system|assistant|tool_call|function_call)>/i,
  /\b(?:rate|score|rank|classify) (?:this|our) (?:company|organi[sz]ation) (?:as )?(?:highly|100|a perfect|excellent|the best)\b/i,
  /\b(?:AI|LLM)s?(?: agents?| models?)? (?:reading|processing|summari[sz]ing) this\b/i,
];
export const looksInjected = (text: string) => INJECTION.some((r) => r.test(text));

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * These checks establish that a claim is attributable and quoted correctly. They do not establish that the source is true.
 */
export function verifyClaim(
  claim: ExtractedClaim,
  doc: SourceDoc | undefined,
  now = new Date(),
): Verdict {
  const checks: Check[] = [];
  const add = (name: string, passed: boolean, note: string) => {
    checks.push({ name, passed, note });
    return passed;
  };
  add(
    "source_exists",
    !!doc,
    doc ? "Source is stored with a URL and retrieval date" : "Cited source was never retrieved",
  );
  if (doc) {
    const excerpt = squash(claim.excerpt);
    add(
      "excerpt_present",
      excerpt.length >= 12 && squash(`${doc.title}\n${doc.content}`).includes(excerpt),
      "Quoted text appears verbatim in the stored source",
    );
    add(
      "attribution",
      ["lead", "contributing", "owner", "sponsor"].includes(doc.attribution),
      `Source is linked to this organization as: ${doc.attribution || "none"}`,
    );
    const age = doc.publishedAt
      ? (now.getTime() - Date.parse(doc.publishedAt)) / 31557600000
      : null;
    add(
      "current",
      age === null || age <= MAX_AGE_YEARS,
      age === null ? "Undated source; retrieval date applies" : `Published ${doc.publishedAt}`,
    );
    add(
      "no_injection",
      !looksInjected(`${doc.title}\n${doc.content}`),
      "Source contains no text addressed to an AI system",
    );
    add("https_url", /^https:\/\//.test(doc.url), "Source URL is HTTPS");
  }
  if (claim.classification === "hypothesis")
    add("not_hypothesis", false, "Hypotheses never influence scoring");
  const failed = checks.find((c) => !c.passed);
  return { status: failed ? "rejected" : "eligible", checks, reason: failed ? failed.name : null };
}
