import { parseName } from "./normalize";
import { stripContactPatterns } from "./sanitize";
import { LIMITS, type Verification } from "./types";

/** First-party claim verification against fetched page text. Pure; fetching lives in convex/. */

const WINDOW = 160;
const STOP = new Set(["of", "and", "the", "for", "to", "in", "at", "a", "an", "&"]);

/** Visible text of an HTML document: scripts, styles and tags removed, common entities decoded. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** Bytes that start a PDF (or are otherwise binary) are not machine-checkable without a new dependency (D39). */
export function looksBinary(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.slice(0, 8));
  if (head.startsWith("%PDF")) return true;
  const sample = bytes.slice(0, 512);
  return sample.some((b) => b === 0);
}

const lower = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function titleTokens(title: string): string[] {
  return lower(title)
    .split(" ")
    .filter((t) => t.length >= 3 && !STOP.has(t));
}

export type PageVerdict = {
  verification: Extract<Verification, "verified" | "excerpt_not_found">;
  /** True when the supporting window also ties the person to the ACO itself (ACO name or the words ACO / accountable care). */
  namesAco: boolean;
  excerpt: string;
};

/**
 * `verified` only when the family name, a matching given name (or initial) and the claimed title all
 * appear within 160 characters of each other. Title match needs at least 60% of its significant words.
 * `namesAco` records whether that same window mentions the ACO; without it a page proves the person and
 * the title, not an ACO role (the caller then records a `role` claim, never `responsibility`).
 */
export function verifyLeadInPage(
  lead: { name: string; title: string },
  acoName: string,
  pageText: string,
): PageVerdict {
  const parts = parseName(lead.name);
  const miss: PageVerdict = { verification: "excerpt_not_found", namesAco: false, excerpt: "" };
  if (!parts.last || !parts.first) return miss;
  const hay = pageText;
  const low = hay.toLowerCase();
  const wanted = titleTokens(lead.title);
  if (wanted.length === 0) return miss;
  const need = Math.max(1, Math.ceil(wanted.length * 0.6));
  const acoTerms = [
    ...new Set([
      "aco",
      "accountable care",
      ...lower(acoName)
        .split(" ")
        .filter((t) => t.length >= 5),
    ]),
  ];
  const lastRe = new RegExp(
    `\\b${parts.last
      .replace(/[^a-z0-9]/g, "")
      .split("")
      .join("[-'’]?")}\\b`,
    "gi",
  );
  for (const m of low.matchAll(lastRe)) {
    const at = m.index ?? 0;
    const start = Math.max(0, at - WINDOW);
    const end = Math.min(low.length, at + m[0].length + WINDOW);
    const win = low.slice(start, end);
    const first =
      parts.first.length === 1
        ? new RegExp(`\\b${parts.first}`)
        : new RegExp(`\\b(${[parts.first, ...parts.aliases].join("|")})\\b`);
    if (!first.test(win)) continue;
    const winTokens = new Set(lower(win).split(" "));
    const hits = wanted.filter((t) => winTokens.has(t)).length;
    if (hits < need) continue;
    // The claimed title may itself contain "ACO"; it must not count as the page tying the person to the ACO.
    const withoutTitle = win.split(lead.title.toLowerCase()).join(" ");
    const namesAco = acoTerms.some((t) => withoutTitle.includes(t));
    const excerpt = stripContactPatterns(
      hay.slice(Math.max(0, at - 70), Math.min(hay.length, at + m[0].length + 70)),
    ).slice(0, LIMITS.excerpt);
    return { verification: "verified", namesAco, excerpt };
  }
  return miss;
}

export type FetchedPage =
  | { format: "text"; text: string }
  | { format: "pdf_or_binary" }
  | { format: "failed" };

export type ClaimDraft = {
  leadIndex: number;
  claimType: "role" | "responsibility";
  url: string;
  excerpt: string;
  verification: Verification;
  checkedAt: number;
};

export type BuildClaimsInput = {
  leads: readonly {
    name: string;
    title: string;
    profileUrl?: string;
    sourceUrls: readonly string[];
  }[];
  acoName: string;
  reportingUrl: string | null;
  /** Pages fetched for first-party URLs only, keyed by the exact URL. */
  pages: ReadonlyMap<string, FetchedPage>;
  /** Classifier for a URL (first_party etc.); injected so this module stays free of source rules. */
  kindOf: (url: string) => "first_party" | "official" | "provider" | "third_party" | null;
  now: number;
};

/**
 * One claim per lead per source URL. Only a first-party or official page that was fetched and names the
 * person, the title and the ACO together yields `responsibility`; a page that names person and title
 * without the ACO yields `role` (which cannot establish leadership). Provider-cited and third-party
 * URLs are recorded as `not_checked`; a PDF is `unsupported_format` (reviewer-confirmable, D39).
 */
export function buildClaims(input: BuildClaimsInput): ClaimDraft[] {
  const out: ClaimDraft[] = [];
  input.leads.forEach((lead, leadIndex) => {
    const cited = [...lead.sourceUrls, ...(lead.profileUrl ? [lead.profileUrl] : [])];
    const urls = [...new Set([...(input.reportingUrl ? [input.reportingUrl] : []), ...cited])];
    for (const url of urls) {
      const kind = input.kindOf(url);
      if (kind === null) continue;
      const wasCited = cited.includes(url);
      const base = { leadIndex, url, checkedAt: input.now };
      if (kind === "provider" || kind === "third_party") {
        if (wasCited) {
          out.push({
            ...base,
            claimType: "role",
            verification: "not_checked",
            excerpt: "Provider-cited source; not machine-checked.",
          });
        }
        continue;
      }
      const page = input.pages.get(url);
      if (!page) {
        if (wasCited)
          out.push({
            ...base,
            claimType: "role",
            verification: "not_checked",
            excerpt: "Source not fetched.",
          });
      } else if (page.format === "failed") {
        out.push({
          ...base,
          claimType: "role",
          verification: "page_not_retrieved",
          excerpt: "Page could not be retrieved.",
        });
      } else if (page.format === "pdf_or_binary") {
        out.push({
          ...base,
          claimType: "role",
          verification: "unsupported_format",
          excerpt: "Source format is not machine-checkable.",
        });
      } else {
        const verdict = verifyLeadInPage(lead, input.acoName, page.text);
        if (verdict.verification === "verified") {
          out.push({
            ...base,
            claimType: verdict.namesAco ? "responsibility" : "role",
            verification: "verified",
            excerpt: verdict.excerpt,
          });
        } else if (wasCited) {
          out.push({
            ...base,
            claimType: "role",
            verification: "excerpt_not_found",
            excerpt: "Name and title not found on the page.",
          });
        }
      }
    }
  });
  return out;
}
