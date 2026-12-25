import {
  participantNamesOf,
  type QualSummary,
  qualify,
  rosterFactsOf,
  summarize,
} from "../../domain/qualification/assemble";
import type { ActiveStrategy } from "../../domain/qualification/config";
import type { Qualification } from "../../domain/qualification/types";
import type { Doc } from "../_generated/dataModel";
import type { EnrichmentSet } from "../enrichmentRead";
import { evidenceForRun, type ResearchRunData } from "../research";
import { currentEvaluationDate } from "./evaluation";

export type ScoredOrg = {
  qualification: Qualification;
  q: QualSummary;
  /** null = not researched. eligible = facts that count toward the score (policy v2). */
  research: { eligible: number; facts: number } | null;
};

/**
 * Scores one organization from already-loaded enrichment and its latest completed research run.
 * Pure over its arguments: callers load enrichment and research ONCE and score many organizations,
 * which is what keeps list, overview and discovery inside Convex's query time limit.
 */
export function scoreOrg(
  org: Doc<"organizations">,
  enrichment: EnrichmentSet,
  run: ResearchRunData | undefined,
  strategy: ActiveStrategy,
): ScoredOrg {
  const names = participantNamesOf(enrichment.participants.get(org.externalId) ?? null);
  const evidence = run
    ? evidenceForRun(run, { externalId: org.externalId, name: org.name, participantNames: names })
    : null;
  const qualification = qualify(
    {
      externalId: org.externalId,
      roster: rosterFactsOf(
        org.rosterStatus,
        org.track,
        org.aip,
        org.pss,
        enrichment.roster.get(org.externalId) ?? null,
      ),
      py2024Cells: enrichment.py2024.get(org.externalId) ?? null,
      participantCells: enrichment.participants.get(org.externalId) ?? null,
      research: evidence,
      asOf: currentEvaluationDate(),
    },
    strategy,
  );
  return {
    qualification,
    q: summarize(qualification, enrichment.participants.has(org.externalId) ? names.length : null),
    research: run
      ? {
          eligible: evidence?.facts.length ?? 0,
          facts: run.result.findings.filter((f) => f.kind === "fact").length,
        }
      : null,
  };
}
