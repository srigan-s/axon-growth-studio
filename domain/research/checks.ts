import type { FetchedPage } from "./response";
import type { ResearchResult } from "./types";
import { normalizeUrl } from "./validate";
import { type VerificationOutcome, verifyExcerpt } from "./verification";

export type CheckRow = { findingId: string; url: string; outcome: VerificationOutcome };

/** Verifies every finding source's excerpt against pages the fetch tool returned during the run. */
export function checksFor(
  result: ResearchResult,
  pages: ReadonlyMap<string, FetchedPage>,
): CheckRow[] {
  const byNorm = new Map([...pages].map(([u, p]) => [normalizeUrl(u) ?? u, p]));
  const rows: CheckRow[] = [];
  for (const f of result.findings) {
    for (const s of f.sources) {
      const page = byNorm.get(normalizeUrl(s.url) ?? s.url);
      rows.push({
        findingId: f.id,
        url: s.url,
        outcome: page ? verifyExcerpt(s.excerpt, page.text, page.format) : "page_not_retrieved",
      });
    }
  }
  return rows;
}
