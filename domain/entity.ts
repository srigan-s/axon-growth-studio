const SUFFIX =
  /\b(?:inc|incorporated|ltd|limited|llc|plc|corp|corporation|co|company|gmbh|ag|sa|sas|bv|nv|ab|kk|holdings?|group)\b/g;

export function normalizeName(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(SUFFIX, " ")
      // "Eli Lilly and Company" leaves a dangling "and" once the suffix is gone.
      .replace(/\band\s*$/, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(/^https?:/.test(url) ? url : `https://${url}`).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return null;
  }
}
const bigrams = (s: string) => {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const b = s.slice(i, i + 2);
    m.set(b, (m.get(b) ?? 0) + 1);
  }
  return m;
};
/** Sørensen–Dice similarity on character bigrams. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a),
    B = bigrams(b);
  let hit = 0;
  for (const [k, n] of A) hit += Math.min(n, B.get(k) ?? 0);
  return (2 * hit) / (a.length + b.length - 2);
}

export interface Identity {
  id?: string;
  name: string;
  aliases: string[];
  domain: string | null;
  openalexId: string | null;
  rorId: string | null;
  country: string | null;
}
export type Resolution =
  | { action: "same"; reason: string }
  | { action: "review"; reason: string; similarity: number }
  | { action: "distinct" };
const REVIEW_THRESHOLD = 0.86;

/** Only a shared registry identifier merges automatically. Everything weaker is sent to a person. */
export function resolve(a: Identity, b: Identity): Resolution {
  if (a.rorId && a.rorId === b.rorId) return { action: "same", reason: "Same ROR ID" };
  if (a.openalexId && a.openalexId === b.openalexId)
    return { action: "same", reason: "Same OpenAlex ID" };
  const na = [a.name, ...a.aliases].map(normalizeName).filter((x) => x.length > 2),
    nb = [b.name, ...b.aliases].map(normalizeName).filter((x) => x.length > 2);
  const exact = na.some((x) => nb.includes(x)),
    sameDomain = !!a.domain && a.domain === b.domain;
  const registriesConflict = !!((a.rorId && b.rorId) || (a.openalexId && b.openalexId));
  if (exact && sameDomain && !registriesConflict)
    return { action: "same", reason: "Same normalized name and official domain" };
  if (exact)
    return {
      action: "review",
      similarity: 1,
      reason: registriesConflict
        ? "Same name but separate registry records, possibly regional entities"
        : "Same normalized name without a shared identifier",
    };
  if (sameDomain) return { action: "review", similarity: 0.9, reason: "Same official domain" };
  const s = similarity(normalizeName(a.name), normalizeName(b.name));
  return s >= REVIEW_THRESHOLD
    ? { action: "review", similarity: Math.round(s * 100) / 100, reason: "Very similar names" }
    : { action: "distinct" };
}
