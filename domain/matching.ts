import { TOOLS } from "./taxonomy";

export const MATCH_VERSION = "match-1.0.0";
/** Most points each part can add to a match score. They sum to 100. */
export const MATCH_WEIGHTS = {
  taxonomy: 60,
  toolOverlap: 15,
  textSimilarity: 10,
  documentation: 15,
} as const;
export interface Capability {
  key: string;
  name: string;
  description: string;
  workflowKeys: string[];
  integrations: string[];
  verificationStatus: string;
  documentationUrl: string;
}
export interface MatchClaim {
  id: string;
  claimType: string;
  claimKey: string;
  sourceId: string;
  excerpt: string;
  confidence: string;
}
export interface Match {
  capabilityKey: string;
  score: number;
  components: {
    taxonomy: number;
    toolOverlap: number;
    textSimilarity: number;
    documentation: number;
  };
  claimIds: string[];
  workflowKeys: string[];
  toolKeys: string[];
}

const STOP = new Set(
  "the and for with from that this are was were has have can our their its into using used use based which these those than such also not but between within across over more most other new results result show shows here study".split(
    " ",
  ),
);
const tokens = (s: string) =>
  (s.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? [])
    .filter((t) => !STOP.has(t))
    .map((t) => t.replace(/(?:ies)$/, "y").replace(/(?:s|ing|ed)$/, ""));

/** TF-IDF cosine similarity. This is lexical similarity, not an embedding model. */
export function tfidfSimilarity(query: string, docs: string[]): number[] {
  const all = [query, ...docs].map((d) => {
    const m = new Map<string, number>();
    for (const t of tokens(d)) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  });
  const df = new Map<string, number>();
  for (const m of all) for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const vec = all.map((m) => {
    const v = new Map<string, number>();
    let n = 0;
    for (const [t, c] of m) {
      const x = (1 + Math.log(c)) * Math.log(1 + all.length / (df.get(t) ?? 1));
      v.set(t, x);
      n += x * x;
    }
    return { v, n: Math.sqrt(n) || 1 };
  });
  const q = vec[0];
  if (!q) return [];
  return vec.slice(1).map((d) => {
    let s = 0;
    for (const [t, x] of q.v) s += x * (d.v.get(t) ?? 0);
    return s / (q.n * d.n);
  });
}

export function matchCapabilities(caps: Capability[], claims: MatchClaim[]): Match[] {
  const wf = claims.filter((c) => c.claimType === "workflow");
  const corpus = [...new Set(wf.map((c) => c.excerpt))].join(" \n");
  const sims = corpus
    ? tfidfSimilarity(
        corpus,
        caps.map((c) => `${c.name} ${c.description}`),
      )
    : caps.map(() => 0);
  const maxSim = Math.max(...sims, 1e-9);
  const toolKeys = new Set(claims.filter((c) => c.claimType === "tool").map((c) => c.claimKey));
  return caps
    .flatMap((cap, i) => {
      const hits = wf.filter((c) => cap.workflowKeys.includes(c.claimKey));
      if (!hits.length) return []; // text similarity alone never creates an opportunity
      const weight = hits.reduce((n, c) => n + (c.confidence === "high" ? 1 : 0.6), 0);
      const names = cap.integrations.map((x) => x.toLowerCase());
      const tools = TOOLS.filter(
        (t) =>
          t.axon && toolKeys.has(t.key) && names.some((n) => n.includes(t.label.toLowerCase())),
      );
      const c = {
        taxonomy: 1 - Math.exp(-weight / 3),
        toolOverlap: Math.min(1, tools.length / 2),
        textSimilarity: (sims[i] ?? 0) / maxSim,
        documentation:
          cap.verificationStatus === "documented"
            ? 1
            : cap.verificationStatus === "inferred"
              ? 0.5
              : 0,
      };
      const score =
        Math.round(
          10 *
            (MATCH_WEIGHTS.taxonomy * c.taxonomy +
              MATCH_WEIGHTS.toolOverlap * c.toolOverlap +
              MATCH_WEIGHTS.textSimilarity * c.textSimilarity +
              MATCH_WEIGHTS.documentation * c.documentation),
        ) / 10;
      return [
        {
          capabilityKey: cap.key,
          score,
          components: c,
          workflowKeys: [...new Set(hits.map((h) => h.claimKey))].sort(),
          toolKeys: tools.map((t) => t.key),
          claimIds: [...hits]
            .sort((a, b) =>
              a.confidence === b.confidence
                ? a.id < b.id
                  ? -1
                  : 1
                : a.confidence === "high"
                  ? -1
                  : 1,
            )
            .slice(0, 6)
            .map((h) => h.id),
        },
      ];
    })
    .sort((a, b) => b.score - a.score || (a.capabilityKey < b.capabilityKey ? -1 : 1));
}
