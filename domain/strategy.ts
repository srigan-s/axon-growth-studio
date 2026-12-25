import { z } from "zod";
import { DEFAULT_WEIGHTS, DIMENSIONS } from "./scoring";

const strings = z.array(z.string().max(80)).max(60).default([]);
export const StrategyConfig = z.object({
  orgTypes: strings,
  countries: strings,
  workflows: strings,
  modalities: strings,
  therapeuticAreas: strings,
  sizeBands: strings,
  minTopicWorks: z.number().int().min(0).max(10000).default(0),
  minTools: z.number().int().min(0).max(30).default(0),
  requireFundingSignal: z.boolean().default(false),
  requireTimingSignal: z.boolean().default(false),
  requireClinicalProgram: z.boolean().default(false),
  requireCapabilityMatch: z.boolean().default(false),
  minCoverage: z.number().min(0).max(100).default(0),
  excludeDispositions: strings,
  excludedOrganizationIds: z.array(z.string().max(80)).max(500).default([]),
  excludedAreas: strings,
  weights: z
    .object(
      Object.fromEntries(DIMENSIONS.map((d) => [d, z.number().min(0).max(100)])) as Record<
        (typeof DIMENSIONS)[number],
        z.ZodNumber
      >,
    )
    .refine((w) => Object.values(w).some((x) => x > 0), "At least one weight must be positive")
    .default(DEFAULT_WEIGHTS),
  batchSize: z.number().int().min(1).max(50).default(10),
  explorationShare: z.number().min(0).max(1).default(0.7),
});
export type StrategyConfig = z.infer<typeof StrategyConfig>;

export interface Candidate {
  id: string;
  name: string;
  orgType: string;
  country: string | null;
  sizeBand: string | null;
  disposition: string;
  topicWorks: number | null;
  focus: string[];
  modalities: string[];
  therapeuticAreas: string[];
  tools: string[];
  stages: string[];
  dimensions: { dimension: string; score: number | null }[];
  matchCount: number;
}
/** Returns the first reason a candidate fails the profile, or null when it passes. */
export function exclusionReason(o: Candidate, c: StrategyConfig, coverage: number): string | null {
  const any = (want: string[], have: string[]) =>
    !want.length || want.some((x) => have.includes(x));
  const scored = (d: string) => o.dimensions.some((x) => x.dimension === d && x.score !== null);
  if (c.excludedOrganizationIds.includes(o.id)) return "Explicitly excluded";
  if (c.excludeDispositions.includes(o.disposition))
    return `Relationship: ${o.disposition.replaceAll("_", " ")}`;
  if (!any(c.orgTypes, [o.orgType])) return "Organization type";
  if (!any(c.countries, o.country ? [o.country] : [])) return "Region";
  if (!any(c.sizeBands, o.sizeBand ? [o.sizeBand] : [])) return "Organization size";
  if (
    c.excludedAreas.some(
      (x) => o.therapeuticAreas.includes(x) || o.focus.includes(x) || o.modalities.includes(x),
    )
  )
    return "Excluded scientific area";
  if (!any(c.workflows, o.focus)) return "Research focus";
  if (!any(c.modalities, o.modalities)) return "Modality";
  if (!any(c.therapeuticAreas, o.therapeuticAreas)) return "Therapeutic area";
  if ((o.topicWorks ?? 0) < c.minTopicWorks) return "Publication activity";
  if (o.tools.length < c.minTools) return "Computational sophistication";
  if (c.requireFundingSignal && !scored("funding_capacity")) return "No funding signal";
  if (c.requireTimingSignal && !scored("commercial_timing")) return "No timing signal";
  if (c.requireClinicalProgram && !o.stages.length) return "No clinical program";
  if (c.requireCapabilityMatch && !o.matchCount) return "No Axon capability match";
  if (coverage < c.minCoverage) return "Evidence coverage";
  return null;
}
