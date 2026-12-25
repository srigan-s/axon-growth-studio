/** Name, profile-URL and employer normalization. Pure and deterministic; no I/O. */

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "mx", "prof", "professor"]);
const CREDENTIALS = new Set([
  "md",
  "do",
  "mba",
  "mha",
  "mph",
  "mhsa",
  "msn",
  "dnp",
  "phd",
  "rn",
  "np",
  "pa",
  "pac",
  "cpa",
  "jd",
  "ms",
  "msc",
  "ma",
  "bsn",
  "fache",
  "facp",
  "faafp",
  "facc",
  "cphq",
  "cmpe",
  "jr",
  "sr",
  "ii",
  "iii",
  "iv",
]);

const stripDiacritics = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "");

export type NameParts = {
  /** Lowercase given name; "" when only one token exists. */
  first: string;
  /** Lowercase family name. */
  last: string;
  /** Given-name aliases from a parenthetical, e.g. "Michael (Mike) Barbati" gives ["mike"]. */
  aliases: string[];
};

/** Parses a display name into given/family parts without honorifics, credentials, middle names or punctuation. */
export function parseName(raw: string): NameParts {
  const aliases: string[] = [];
  const withoutParens = raw.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    for (const a of normalizeTokens(inner)) aliases.push(a);
    return " ";
  });
  // Credentials usually follow a comma ("Jane Roe, MD, MBA"): drop everything after the first comma.
  const beforeComma = withoutParens.split(",")[0] ?? "";
  const tokens = normalizeTokens(beforeComma).filter((t) => !HONORIFICS.has(t));
  while (tokens.length > 1 && CREDENTIALS.has(tokens[tokens.length - 1] as string)) tokens.pop();
  const significant = tokens.filter((t, i) => t.length > 1 || i === 0 || i === tokens.length - 1);
  if (significant.length === 0) return { first: "", last: "", aliases };
  if (significant.length === 1) return { first: "", last: significant[0] as string, aliases };
  return {
    first: significant[0] as string,
    last: significant[significant.length - 1] as string,
    aliases,
  };
}

function normalizeTokens(s: string): string[] {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/['’-]/g, "") // hyphenated and apostrophe names stay one token ("smith-jones" -> "smithjones")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t !== "");
}

/** Canonical comparison form: "<first> <last>" (middle names, initials, honorifics and credentials removed). */
export function normalizeName(raw: string): string {
  const p = parseName(raw);
  return [p.first, p.last].filter((x) => x !== "").join(" ");
}

const LEGAL_SUFFIX = new Set(["llc", "inc", "lp", "llp", "pc", "corp", "co", "the", "ltd", "pllc"]);

/** Employer or organization comparison form: lowercase alphanumeric tokens without legal suffixes. */
export function normalizeEmployer(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t !== "" && !LEGAL_SUFFIX.has(t))
    .join(" ");
}

/**
 * Canonical key of a public professional profile: `linkedin.com/in/<slug>`. Only LinkedIn public
 * profile URLs are keyed; any other URL returns null. The URL is never fetched (no scraping).
 */
export function profileKey(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const isLinkedIn = host === "linkedin.com" || host.endsWith(".linkedin.com");
  if (!isLinkedIn) return null;
  const m = /^\/in\/([^/]+)\/?$/i.exec(url.pathname);
  if (!m) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(m[1] as string).toLowerCase();
  } catch {
    return null;
  }
  if (slug === "" || /[\s/]/.test(slug)) return null;
  return `linkedin.com/in/${slug}`;
}
