import { type OpportunityCard, opportunitiesFor } from "../../domain/opportunities/match";
import { BEACON_REGISTRY } from "../../domain/opportunities/registry";
import {
  dimensionKeyOf,
  type EvidenceFingerprint,
  fingerprintKey,
} from "../../domain/outreach/types";
import { participantNamesOf, qualify, rosterFactsOf } from "../../domain/qualification/assemble";
import type { ActiveStrategy } from "../../domain/qualification/config";
import type { Qualification } from "../../domain/qualification/types";
import { makeAssessor } from "../../domain/research/assess";
import { assessFindings, evidenceFrom } from "../../domain/research/evidence";
import type { ResearchEvidence, ResearchResult } from "../../domain/research/types";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { type EnrichmentSet, loadEnrichment } from "../enrichmentRead";
import { runData } from "../research";
import { currentEvaluationDate } from "./evaluation";
import { loadActiveStrategy } from "./strategy";

export type OrgContext = {
  qualification: Qualification;
  participantNames: string[];
  evidence: ResearchEvidence | null;
  opportunities: OpportunityCard[];
  eligibleFindingIds: string[];
  run: Doc<"researchRuns"> | null;
  result: ResearchResult | null;
  fingerprint: EvidenceFingerprint;
  fingerprintKey: string;
};

/**
 * The single place that scores an organization with its latest completed research run.
 *
 * `loadEnrichment` reads every scoring dataset record of the workspace (hundreds of documents,
 * including participant names), so a query that scores several organizations must load it once
 * and pass it in. Calling this per organization without `enrichment` multiplies that read and
 * exceeds Convex's 1 second query limit on the real 511-organization data.
 */
export async function loadOrgContext(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  enrichmentOf?: EnrichmentSet,
  strategyOf?: ActiveStrategy,
): Promise<OrgContext> {
  const enrichment = enrichmentOf ?? (await loadEnrichment(ctx, org.workspaceId));
  // Latest completed run via the per-organization summary (survives any number of later attempts);
  // the recent-runs lookup remains for workspaces whose summaries are not backfilled yet.
  const summary = await ctx.db
    .query("researchSummaries")
    .withIndex("by_workspace_external", (q) =>
      q.eq("workspaceId", org.workspaceId).eq("externalId", org.externalId),
    )
    .unique();
  const pointed = summary?.completedRunId ? await ctx.db.get(summary.completedRunId) : null;
  const runs = pointed
    ? [pointed]
    : await ctx.db
        .query("researchRuns")
        .withIndex("by_org_time", (q) => q.eq("organizationId", org._id))
        .order("desc")
        .take(8);
  const run = runs.find((r) => r.status === "completed" && r.result) ?? null;
  const result = (run?.result as ResearchResult | undefined) ?? null;
  const participantCells = enrichment.participants.get(org.externalId) ?? null;
  const participantNames = participantNamesOf(participantCells);
  const data = run && result ? await runData(ctx, run) : null;
  const assessor = data
    ? makeAssessor({ externalId: org.externalId, name: org.name, participantNames }, data.checks)
    : null;
  const evidence =
    data && assessor ? evidenceFrom(data.runId, data.completedAt, data.result, assessor) : null;
  const strategy = strategyOf ?? (await loadActiveStrategy(ctx, org.workspaceId));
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
      participantCells,
      research: evidence,
      asOf: currentEvaluationDate(),
    },
    strategy,
  );
  const opportunities = opportunitiesFor(
    BEACON_REGISTRY,
    qualification,
    participantCells ? participantNames.length : null,
    result,
    result && assessor ? assessFindings(result, assessor) : null,
  );
  const fingerprint: EvidenceFingerprint = {
    researchRunId: run ? String(run._id) : null,
    policyVersion: qualification.policyVersion,
    numerator: qualification.numerator,
    coverage: qualification.coverage,
    dimensions: dimensionKeyOf(qualification.dimensions),
    eligibleKey: evidence?.eligibleKey ?? "",
  };
  return {
    qualification,
    participantNames,
    evidence,
    opportunities,
    eligibleFindingIds: (evidence?.facts ?? []).map((f) => f.id),
    run,
    result,
    fingerprint,
    fingerprintKey: fingerprintKey(fingerprint),
  };
}
