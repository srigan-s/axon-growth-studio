/**
 * Claim verification, separate from URL discovery. A URL being returned by a tool proves the page
 * exists in search results; it does not prove the page says what a finding says.
 */
export const VERIFICATION_OUTCOMES = [
  "verified",
  "excerpt_not_found",
  "page_not_retrieved",
  "unsupported_format",
  "not_checked",
] as const;
export type VerificationOutcome = (typeof VERIFICATION_OUTCOMES)[number];

export const VERIFICATION_LABEL: Record<VerificationOutcome, string> = {
  verified: "Excerpt found in retrieved source",
  excerpt_not_found: "Excerpt not found in source",
  page_not_retrieved: "Page content not retrieved",
  unsupported_format: "Source format not machine-checkable",
  not_checked: "Not checked",
};

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Checks a supporting excerpt against page text. Exact normalized containment, or (for quotes the model
 * trimmed or lightly reformatted) at least 90% of the excerpt's word 4-grams present in the page. Whether the
 * excerpt actually entails the finding's statement is NOT machine-checked.
 */
export function excerptInPage(excerpt: string, pageText: string): boolean {
  const e = norm(excerpt);
  if (e.split(" ").length < 4) return false;
  const p = norm(pageText);
  if (p.includes(e)) return true;
  const words = e.split(" ");
  const grams: string[] = [];
  for (let i = 0; i + 4 <= words.length; i++) grams.push(words.slice(i, i + 4).join(" "));
  const hit = grams.filter((g) => p.includes(g)).length;
  return grams.length > 0 && hit / grams.length >= 0.9;
}

export function verifyExcerpt(
  excerpt: string,
  pageText: string | null,
  format: "text" | "pdf_or_binary" = "text",
): VerificationOutcome {
  if (format !== "text") return "unsupported_format";
  if (pageText === null) return "page_not_retrieved";
  return excerptInPage(excerpt, pageText) ? "verified" : "excerpt_not_found";
}
