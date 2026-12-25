import { sha256Hex } from "./hash";
import { LABELS, TOOLS } from "./taxonomy";

export const SCORING_VERSION = "fit-1.0.0";
export const DIMENSIONS = [
  "scientific_alignment",
  "workflow_compatibility",
  "research_bottlenecks",
  "funding_capacity",
  "integration_readiness",
  "commercial_timing",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Weights = Record<Dimension, number>;
export const DEFAULT_WEIGHTS: Weights = {
  scientific_alignment: 25,
  workflow_compatibility: 25,
  research_bottlenecks: 15,
  funding_capacity: 15,
  integration_readiness: 10,
  commercial_timing: 10,
};
export const DIMENSION_LABELS: Record<Dimension, string> = {
  scientific_alignment: "Scientific alignment",
  workflow_compatibility: "Axon workflow compatibility",
  research_bottlenecks: "Evidence of research bottlenecks",
  funding_capacity: "Funding and purchasing capacity",
  integration_readiness: "Technical integration readiness",
  commercial_timing: "Commercial timing",
};

export interface RankingConfig {
  coverageFloor: number;
  coverageExponent: number;
  dispositionMultipliers: Record<string, number>;
}
export const DEFAULT_RANKING: RankingConfig = {
  coverageFloor: 0.4,
  coverageExponent: 1,
  dispositionMultipliers: {
    prospect: 1,
    existing_association: 0.5,
    potential_competitor: 0.4,
    out_of_scope: 0.1,
  },
};

export interface ScoringClaim {
  id: string;
  sourceId: string;
  claimType: string;
  claimKey: string;
  confidence: string;
  polarity: "supports" | "contradicts";
  url: string;
  publishedAt: string | null;
}
export interface ScoringInput {
  topicWorks: number | null;
  topicWorksUrl: string | null;
  claims: ScoringClaim[];
  grants: {
    id: string;
    url: string;
    awardUsd: number | null;
    startsOn: string | null;
    active: boolean;
  }[];
  trials: { id: string; url: string; active: boolean }[];
  asOf: string;
}
export interface Ref {
  claimId?: string;
  sourceId?: string;
  url: string;
  label: string;
}
export interface DimensionResult {
  dimension: Dimension;
  score: number | null;
  confidence: "high" | "medium" | "low" | null;
  rationale: string;
  missing: string[];
  supporting: Ref[];
  contradicting: Ref[];
}

/** Diminishing returns: the first few sources matter most. */
const sat = (x: number, k: number) => 1 - Math.exp(-x / k);
const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number) => Math.max(0, Math.min(100, x));
const ref = (c: ScoringClaim): Ref => ({
  claimId: c.id,
  sourceId: c.sourceId,
  url: c.url,
  label: LABELS[c.claimKey] ?? c.claimKey.replaceAll("_", " "),
});
const distinct = (cs: ScoringClaim[]) => new Set(cs.map((c) => c.sourceId)).size;
const conf = (n: number): "high" | "medium" | "low" =>
  n >= 4 ? "high" : n >= 2 ? "medium" : "low";
const monthsBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 2629800000;
const unknown = (
  dimension: Dimension,
  rationale: string,
  missing: string[],
  contradicting: Ref[] = [],
): DimensionResult => ({
  dimension,
  score: null,
  confidence: null,
  rationale,
  missing,
  supporting: [],
  contradicting,
});

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function assessDimensions(input: ScoringInput): DimensionResult[] {
  // Sorting makes the result independent of database row order.
  const claims = [...input.claims].sort((a, b) => (a.id < b.id ? -1 : 1));
  const sup = (type: string) =>
    claims.filter((c) => c.claimType === type && c.polarity === "supports");
  const con = (type: string) =>
    claims.filter((c) => c.claimType === type && c.polarity === "contradicts");
  const workflows = sup("workflow"),
    tools = sup("tool"),
    small = sup("modality").filter((c) =>
      ["small_molecule", "degrader", "covalent", "fragment", "peptide"].includes(c.claimKey),
    );
  const penalise = (score: number, contra: ScoringClaim[]) =>
    clamp(score - Math.min(36, 12 * contra.length));
  const out: DimensionResult[] = [];

  const relevant = distinct(workflows);
  if (!relevant && !small.length)
    out.push(
      unknown(
        "scientific_alignment",
        "No eligible source describes relevant computational or medicinal-chemistry research.",
        ["Publications or research descriptions attributable to the organization"],
      ),
    );
  else {
    const topic = input.topicWorks ?? 0;
    const score = 45 * sat(relevant, 6) + 25 * sat(distinct(small), 4) + 30 * sat(topic, 15);
    out.push({
      dimension: "scientific_alignment",
      score: round1(clamp(score)),
      confidence: conf(relevant),
      contradicting: [],
      rationale: `${n(relevant, "eligible source describes", "eligible sources describe")} relevant computational workflows, ${distinct(small)} refer to small-molecule or related modalities, and OpenAlex lists ${input.topicWorks ?? "an unknown number of"} recent works on computational drug discovery.`,
      missing: input.topicWorks === null ? ["OpenAlex topic publication count"] : [],
      supporting: [...workflows, ...small]
        .slice(0, 12)
        .map(ref)
        .concat(
          input.topicWorksUrl ? [{ url: input.topicWorksUrl, label: "OpenAlex topic count" }] : [],
        ),
    });
  }

  const vendor = con("vendor");
  if (!workflows.length)
    out.push(
      unknown(
        "workflow_compatibility",
        "No eligible source describes a workflow that maps to a documented Axon capability.",
        ["Methods or workflow descriptions"],
        vendor.map(ref),
      ),
    );
  else {
    const byKey = new Map<string, ScoringClaim[]>();
    for (const c of workflows) byKey.set(c.claimKey, [...(byKey.get(c.claimKey) ?? []), c]);
    const strengths = [...byKey]
      .map(([k, cs]) => ({
        k,
        s: sat(
          cs.reduce((n, c) => n + (c.confidence === "high" ? 1 : 0.6), 0),
          2,
        ),
      }))
      .sort((a, b) => b.s - a.s || (a.k < b.k ? -1 : 1));
    const base = (100 * strengths.slice(0, 4).reduce((n, x) => n + x.s, 0)) / 4;
    out.push({
      dimension: "workflow_compatibility",
      score: round1(penalise(base, vendor)),
      confidence: conf(relevant),
      rationale: `Strongest workflow evidence: ${strengths
        .slice(0, 4)
        .map((x) => LABELS[x.k])
        .join(
          ", ",
        )}. Four well-evidenced workflows would score 100.${vendor.length ? " Reduced because the organization's own site suggests it sells discovery software." : ""}`,
      missing: [
        "Whether these workflows run in-house or with collaborators",
        "Workflow throughput and frequency",
      ],
      supporting: workflows.slice(0, 12).map(ref),
      contradicting: vendor.map(ref),
    });
  }

  const bn = sup("bottleneck");
  if (!bn.length)
    out.push(
      unknown(
        "research_bottlenecks",
        "No eligible source describes a relevant limitation. This is unknown, not evidence that none exists.",
        ["Statements about cost, time, accuracy or reproducibility limits"],
      ),
    );
  else
    out.push({
      dimension: "research_bottlenecks",
      score: Math.min(70, 25 + 15 * distinct(bn)),
      confidence: "low",
      contradicting: [],
      rationale: `${n(distinct(bn), "source with affiliated authors describes", "sources with affiliated authors describe")} limitations in this research area. Capped at 70 because published limitations describe a field, not this organization's operations.`,
      missing: ["Direct confirmation of internal workflow problems"],
      supporting: bn.slice(0, 12).map(ref),
    });

  const funding = sup("funding"),
    activeGrants = input.grants.filter((g) => g.active),
    activeTrials = input.trials.filter((t) => t.active);
  const award = activeGrants.reduce((n, g) => n + (g.awardUsd ?? 0), 0);
  if (!funding.length && !activeGrants.length && !activeTrials.length)
    out.push(
      unknown(
        "funding_capacity",
        "No eligible public funding or operating-scale evidence was found.",
        ["Funding, revenue or budget evidence"],
      ),
    );
  else {
    const g = !activeGrants.length
      ? 0
      : award >= 1e7
        ? 50
        : award >= 2e6
          ? 40
          : award >= 5e5
            ? 30
            : 20;
    const t = !activeTrials.length
      ? 0
      : activeTrials.length >= 20
        ? 45
        : activeTrials.length >= 5
          ? 35
          : 25;
    out.push({
      dimension: "funding_capacity",
      score: Math.min(85, g + t + (funding.length ? 35 : 0)),
      confidence: conf(activeGrants.length + funding.length + (activeTrials.length ? 1 : 0)),
      contradicting: [],
      rationale: `${n(activeGrants.length, "active matched NIH award")} totalling $${award.toLocaleString("en-US")}, ${n(activeTrials.length, "active sponsored trial")}, ${n(distinct(funding), "financing mention")}. These indicate operating resources, not an available software budget.`,
      missing: ["Software purchasing budget", "Procurement process"],
      supporting: [
        ...funding.map(ref),
        ...activeGrants.map((x) => ({ sourceId: x.id, url: x.url, label: "NIH award" })),
        ...activeTrials.map((x) => ({ sourceId: x.id, url: x.url, label: "Sponsored trial" })),
      ].slice(0, 12),
    });
  }

  if (!tools.length)
    out.push(
      unknown("integration_readiness", "No eligible source names a computational tool.", [
        "Software stack",
        "Compute environment",
      ]),
    );
  else {
    const keys = new Set(tools.map((c) => c.claimKey));
    const shared = TOOLS.filter((t) => t.axon && keys.has(t.key)),
      other = TOOLS.filter((t) => !t.axon && keys.has(t.key));
    out.push({
      dimension: "integration_readiness",
      score: Math.min(90, 20 + 18 * shared.length + 8 * other.length),
      confidence: conf(distinct(tools)),
      contradicting: [],
      rationale: `Sources name ${n(keys.size, "tool")}; ${shared.length} also appear in Axon's public integration list${shared.length ? ` (${shared.map((t) => t.label).join(", ")})` : ""}.`,
      missing: [
        "Current production software stack",
        "Data restrictions and deployment requirements",
      ],
      supporting: tools.slice(0, 12).map(ref),
    });
  }

  const hiring = sup("hiring"),
    newGrants = activeGrants.filter(
      (g) =>
        g.startsOn &&
        monthsBetween(g.startsOn, input.asOf) <= 18 &&
        monthsBetween(g.startsOn, input.asOf) >= 0,
    );
  const recentFunding = funding.filter(
    (c) => c.publishedAt && monthsBetween(c.publishedAt, input.asOf) <= 18,
  );
  if (!hiring.length && !newGrants.length && !recentFunding.length)
    out.push(
      unknown(
        "commercial_timing",
        "No eligible dated signal suggests a current evaluation window.",
        ["Hiring, new funding or stated tooling initiatives"],
      ),
    );
  else
    out.push({
      dimension: "commercial_timing",
      score: Math.min(
        85,
        (hiring.length ? 40 : 0) + (newGrants.length ? 30 : 0) + (recentFunding.length ? 35 : 0),
      ),
      confidence: conf(hiring.length + newGrants.length + recentFunding.length),
      contradicting: [],
      rationale: `${n(distinct(hiring), "computational hiring signal")}, ${n(newGrants.length, "award")} begun in the past 18 months, ${n(recentFunding.length, "dated recent financing mention")}. None establishes buying intent.`,
      missing: ["Buying intent", "Existing vendor commitments"],
      supporting: [...hiring, ...recentFunding]
        .map(ref)
        .concat(
          newGrants.map((x) => ({ sourceId: x.id, url: x.url, label: "New NIH award" }) as Ref),
        )
        .slice(0, 12),
    });
  return out;
}

export interface FitScore {
  observedFit: number | null;
  coverage: number;
  rankingScore: number | null;
}
/** Weights need not sum to 100. Dimension scores never depend on weights, so strategies can re-rank without re-assessment. */
export function combine(
  dims: { dimension: string; score: number | null }[],
  weights: Weights,
  disposition = "prospect",
  ranking: RankingConfig = DEFAULT_RANKING,
): FitScore {
  const total = DIMENSIONS.reduce((n, d) => n + weights[d], 0);
  if (!(total > 0) || DIMENSIONS.some((d) => !(weights[d] >= 0)))
    throw new Error("Weights must be non-negative and include at least one positive value");
  const assessed = dims.filter((d) => d.score !== null && weights[d.dimension as Dimension] > 0);
  const w = assessed.reduce((n, d) => n + weights[d.dimension as Dimension], 0);
  const coverage = round1((100 * w) / total);
  if (!w) return { observedFit: null, coverage: 0, rankingScore: null };
  const fit =
    assessed.reduce((n, d) => n + (d.score ?? 0) * weights[d.dimension as Dimension], 0) / w;
  const cov = (w / total) ** ranking.coverageExponent;
  const mult = ranking.dispositionMultipliers[disposition] ?? 1;
  return {
    observedFit: round1(fit),
    coverage,
    rankingScore: round1(fit * (ranking.coverageFloor + (1 - ranking.coverageFloor) * cov) * mult),
  };
}

export async function inputHash(input: ScoringInput): Promise<string> {
  const s = {
    ...input,
    claims: [...input.claims].sort((a, b) => (a.id < b.id ? -1 : 1)),
    grants: [...input.grants].sort((a, b) => (a.id < b.id ? -1 : 1)),
    trials: [...input.trials].sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
  return (await sha256Hex(JSON.stringify(s))).slice(0, 16);
}
