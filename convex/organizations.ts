import { v } from "convex/values";
import { type DirectoryFacets, facetsOf, filterAndSort } from "../domain/directory";
import {
  filterAndSortByQualification,
  participantNamesOf,
  type QualSummary,
  qualify,
  rosterFactsOf,
  summarize,
} from "../domain/qualification/assemble";
import type { Qualification } from "../domain/qualification/types";
import type { Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { loadEnrichment } from "./enrichmentRead";
import { MAX_ORGANIZATIONS } from "./ingestionStore";
import { assertOwned, requireMember } from "./lib/auth";
import { currentEvaluationDate } from "./lib/evaluation";
import { scoreOrg } from "./lib/scoredOrgs";
import { loadActiveStrategy } from "./lib/strategy";
import { evidenceForRun, loadResearchRuns } from "./research";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

export type OrganizationRow = {
  _id: Id<"organizations">;
  externalId: string;
  name: string;
  rosterStatus: "active" | "historical_only";
  states: string[];
  track: "basic" | "enhanced" | "unknown";
  basicLevel: string | null;
  agreementPeriodNum: number | null;
  aip: boolean | null;
  pss: boolean | null;
  q: QualSummary;
};

const toRow = (org: Doc<"organizations">, q: QualSummary): OrganizationRow => ({
  _id: org._id,
  externalId: org.externalId,
  name: org.name,
  rosterStatus: org.rosterStatus,
  states: org.states,
  track: org.track,
  basicLevel: org.basicLevel,
  agreementPeriodNum: org.agreementPeriodNum,
  aip: org.aip,
  pss: org.pss,
  q,
});

/**
 * Directory. Defaults to active organizations; historical_only appears only when asked for.
 * Bounded: reads one indexed status range (at most MAX_ORGANIZATIONS documents), filters in memory
 * and pages by offset. Sort is stable: name (case-insensitive) then ACO ID.
 */
export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    status: v.union(v.literal("active"), v.literal("historical_only")),
    search: v.optional(v.string()),
    state: v.optional(v.string()),
    track: v.optional(v.union(v.literal("basic"), v.literal("enhanced"))),
    sort: v.optional(
      v.union(v.literal("qualification"), v.literal("fit"), v.literal("name"), v.literal("scale")),
    ),
    evidence: v.optional(v.literal("py2024")),
    financial: v.optional(v.literal("earned")),
    vbc: v.optional(v.literal("differentiated")),
    minScale: v.optional(v.number()),
    cursor: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    items: (OrganizationRow & {
      research: { eligible: number; facts: number } | null;
      shortlisted: boolean;
    })[];
    total: number;
    nextCursor: string | null;
    truncated: boolean;
    facets: DirectoryFacets;
  }> => {
    await requireMember(ctx, args.workspaceId);
    const docs = await ctx.db
      .query("organizations")
      .withIndex("by_workspace_status_name", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("rosterStatus", args.status),
      )
      .take(MAX_ORGANIZATIONS + 1);
    const truncated = docs.length > MAX_ORGANIZATIONS;
    const all = docs.slice(0, MAX_ORGANIZATIONS);
    const enrichment = await loadEnrichment(ctx, args.workspaceId);
    const researchRuns = await loadResearchRuns(ctx, args.workspaceId);
    const strategy = await loadActiveStrategy(ctx, args.workspaceId);
    const scored = filterAndSort(all, {
      search: args.search,
      state: args.state,
      track: args.track,
    }).map((org) => {
      const scoredOrg = scoreOrg(org, enrichment, researchRuns.get(org.externalId), strategy);
      return {
        research: scoredOrg.research,
        org,
        name: org.name,
        externalId: org.externalId,
        q: scoredOrg.q,
      };
    });
    const filtered = filterAndSortByQualification(scored, {
      sort: args.sort,
      evidence: args.evidence,
      financial: args.financial,
      vbc: args.vbc,
      minScale: args.minScale,
    });
    const limit = Math.min(Math.max(Math.floor(args.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const offset = /^\d+$/.test(args.cursor ?? "") ? Number(args.cursor) : 0;
    const shortlistRows = await ctx.db
      .query("shortlist")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", args.workspaceId))
      .take(500);
    const shortlisted = new Set(shortlistRows.map((r) => String(r.organizationId)));
    const items = filtered.slice(offset, offset + limit).map((entry) => ({
      ...toRow(entry.org, entry.q),
      research: entry.research,
      shortlisted: shortlisted.has(String(entry.org._id)),
    }));
    const next = offset + limit;
    return {
      items,
      total: filtered.length,
      nextCursor: next < filtered.length ? String(next) : null,
      truncated,
      facets: facetsOf(all),
    };
  },
});

export type OrganizationDetail = {
  organization: OrganizationRow & {
    nameHistory: { name: string; snapshotId: Id<"sourceSnapshots"> }[];
  };
  source: {
    snapshotId: Id<"sourceSnapshots">;
    status: string;
    sourceUrl: string;
    inputSha256: string | null;
    expectedSha256: string;
    provenanceKind: "original" | "sanitized_fixture";
    originalSha256: string | null;
    periodStart: string;
    periodEnd: string;
    retrievedAt: number | null;
    parserVersion: string;
    rowNumber: number | null;
    rowHash: string | null;
  };
  observations: { column: string; cell: unknown }[];
  qualification: Qualification;
  participants: { count: number | null; names: string[]; truncated: boolean };
  /** Every dataset used by the score, with period and provenance, for citation. */
  citations: {
    dataset: string;
    label: string;
    period: string;
    snapshotId: Id<"sourceSnapshots"> | null;
    inputSha256: string | null;
    provenanceKind: "original" | "sanitized_fixture" | null;
    parserVersion: string | null;
    rowHash: string | null;
    present: boolean;
  }[];
};

const PARTICIPANT_NAME_PREVIEW = 25;

/** Organization detail and source observations (evidence inspector for 1B.1). */
export const get = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args): Promise<OrganizationDetail> => {
    await requireMember(ctx, args.workspaceId);
    const org = assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const snapshot = assertOwned(await ctx.db.get(org.lastRosterSnapshotId), args.workspaceId);
    const record = await ctx.db
      .query("sourceRecords")
      .withIndex("by_snapshot_key", (q) =>
        q.eq("snapshotId", snapshot._id).eq("rowKey", org.externalId),
      )
      .unique();
    const enrichment = await loadEnrichment(ctx, args.workspaceId);
    const researchRuns = await loadResearchRuns(ctx, args.workspaceId);
    const rosterCells = enrichment.roster.get(org.externalId) ?? null;
    const py2024Cells = enrichment.py2024.get(org.externalId) ?? null;
    const participantCells = enrichment.participants.get(org.externalId) ?? null;
    const names = participantNamesOf(participantCells);
    const runForOrg = researchRuns.get(org.externalId);
    const strategy = await loadActiveStrategy(ctx, args.workspaceId);
    const qualification = qualify(
      {
        externalId: org.externalId,
        roster: rosterFactsOf(org.rosterStatus, org.track, org.aip, org.pss, rosterCells),
        py2024Cells,
        participantCells,
        research: runForOrg
          ? evidenceForRun(runForOrg, {
              externalId: org.externalId,
              name: org.name,
              participantNames: names,
            })
          : null,
        asOf: currentEvaluationDate(),
      },
      strategy,
    );
    const cite = async (
      dataset: "mssp_roster" | "mssp_py2024_results" | "mssp_participants",
      label: string,
      period: string,
      hasRecord: boolean,
    ) => {
      const snap = enrichment.snapshots[dataset];
      let rowHash: string | null = null;
      if (snap && hasRecord) {
        const rec = await ctx.db
          .query("sourceRecords")
          .withIndex("by_snapshot_key", (q) =>
            q.eq("snapshotId", snap._id).eq("rowKey", org.externalId),
          )
          .unique();
        rowHash = rec?.rowHash ?? null;
      }
      return {
        dataset,
        label,
        period,
        snapshotId: snap?._id ?? null,
        inputSha256: snap?.inputSha256 ?? null,
        provenanceKind: snap?.provenance.kind ?? null,
        parserVersion: snap?.parserVersion ?? null,
        rowHash,
        present: hasRecord,
      };
    };
    const citations = [
      await cite("mssp_roster", "MSSP ACO roster", "2026", rosterCells !== null),
      await cite(
        "mssp_py2024_results",
        "Financial and quality results",
        "PY2024",
        py2024Cells !== null,
      ),
      await cite(
        "mssp_participants",
        "ACO participants (legal names)",
        "2026",
        participantCells !== null,
      ),
    ];
    return {
      qualification,
      participants: {
        count: participantCells ? names.length : null,
        names: names.slice(0, PARTICIPANT_NAME_PREVIEW),
        truncated: names.length > PARTICIPANT_NAME_PREVIEW,
      },
      citations,
      organization: {
        ...toRow(org, summarize(qualification, participantCells ? names.length : null)),
        nameHistory: org.nameHistory,
      },
      source: {
        snapshotId: snapshot._id,
        status: snapshot.status,
        sourceUrl: snapshot.sourceUrl,
        inputSha256: snapshot.inputSha256 ?? null,
        expectedSha256: snapshot.expectedSha256,
        provenanceKind: snapshot.provenance.kind,
        originalSha256:
          snapshot.provenance.kind === "sanitized_fixture"
            ? snapshot.provenance.originalSha256
            : null,
        periodStart: snapshot.periodStart,
        periodEnd: snapshot.periodEnd,
        retrievedAt: snapshot.retrievedAt ?? null,
        parserVersion: snapshot.parserVersion,
        rowNumber: record?.rowNumber ?? null,
        rowHash: record?.rowHash ?? null,
      },
      observations: record?.cells ?? [],
    };
  },
});
