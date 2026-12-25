import {
  BOTTLENECKS,
  MODALITIES,
  SITE_SIGNALS,
  type Term,
  THERAPEUTIC_AREAS,
  TOOLS,
  WORKFLOWS,
} from "./taxonomy";

export interface SourceDoc {
  id: string;
  sourceType: string;
  title: string;
  content: string;
  url: string;
  publishedAt: string | null;
  attribution: string;
}
export interface ExtractedClaim {
  sourceId: string;
  claimType: string;
  claimKey: string;
  statement: string;
  excerpt: string;
  classification: "fact" | "inference" | "hypothesis";
  confidence: "high" | "medium" | "low";
  polarity: "supports" | "contradicts";
  extractor: string;
}
export const EXTRACTOR = "lexicon-1.0";
const MAX_EXCERPT = 420;

/** Returns the sentence around a match as a verbatim slice of the text, so it can be re-verified by substring search. */
export function sentenceAround(text: string, index: number, length: number): string {
  let start = 0;
  for (const m of text.slice(0, index).matchAll(/[.!?]\s+(?=[A-Z0-9(])|\n+/g))
    start = m.index + m[0].length;
  const tail = text.slice(index + length).match(/[.!?](?=\s+[A-Z0-9(]|\s*$)|\n/);
  let end = tail ? index + length + (tail.index ?? 0) + (tail[0] === "\n" ? 0 : 1) : text.length;
  if (end - start > MAX_EXCERPT) {
    start = Math.max(start, index - 160);
    end = Math.min(end, start + MAX_EXCERPT);
    if (end < index + length) end = index + length;
  }
  return text.slice(start, end).trim();
}

function find(doc: SourceDoc, t: Term) {
  const text = `${doc.title}\n${doc.content}`;
  const m = t.re.exec(text);
  return m ? sentenceAround(text, m.index, m[0].length) : null;
}

const describe = (doc: SourceDoc, org: string) =>
  doc.sourceType === "publication"
    ? `A publication with ${org}-affiliated authors`
    : doc.sourceType === "grant"
      ? `An NIH-funded project at ${org}`
      : doc.sourceType === "trial"
        ? `A registered trial sponsored by ${org}`
        : `${org}'s website`;

export function extractClaims(doc: SourceDoc, orgName: string): ExtractedClaim[] {
  const who = describe(doc, orgName);
  const lead = doc.attribution === "lead" || doc.sourceType !== "publication";
  const out: ExtractedClaim[] = [];
  const add = (
    claimType: string,
    claimKey: string,
    statement: string,
    excerpt: string,
    o: Partial<ExtractedClaim> = {},
  ) =>
    out.push({
      sourceId: doc.id,
      claimType,
      claimKey,
      statement,
      excerpt,
      classification: "fact",
      confidence: lead ? "high" : "medium",
      polarity: "supports",
      extractor: EXTRACTOR,
      ...o,
    });

  if (doc.sourceType !== "trial") {
    for (const t of WORKFLOWS) {
      const x = find(doc, t);
      if (x)
        add(
          "workflow",
          t.key,
          `${who} refers to ${t.label.toLowerCase().replace("qsar", "QSAR").replace("admet", "ADMET")}.`,
          x,
        );
    }
    for (const t of TOOLS) {
      const x = find(doc, t);
      if (x) add("tool", t.key, `${who} names ${t.label}.`, x);
    }
  }
  for (const t of MODALITIES) {
    const x = find(doc, t);
    if (x) add("modality", t.key, `${who} refers to ${t.label.toLowerCase()}.`, x);
  }
  for (const t of THERAPEUTIC_AREAS) {
    const x = find(doc, t);
    if (x)
      add("therapeutic_area", t.key, `${who} refers to ${t.label.toLowerCase()}.`, x, {
        confidence: "medium",
      });
  }

  // A bottleneck phrase only counts beside a recognised workflow in the same document.
  if (
    (doc.sourceType === "publication" || doc.sourceType === "grant") &&
    out.some((c) => c.claimType === "workflow")
  )
    for (const t of BOTTLENECKS) {
      const x = find(doc, t);
      if (x)
        add(
          "bottleneck",
          t.key,
          `${who} describes ${t.label} as a limitation in this research area. This is not evidence about ${orgName}'s internal operations.`,
          x,
          { classification: "inference", confidence: "low" },
        );
    }
  if (doc.sourceType === "website")
    for (const s of SITE_SIGNALS) {
      const x = find(doc, s);
      if (x)
        add(s.type, s.key, `${orgName}'s website mentions ${s.label}.`, x, {
          polarity: s.polarity,
          classification: s.type === "vendor" ? "inference" : "fact",
          confidence: "medium",
        });
    }
  return out;
}
