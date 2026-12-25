import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { MAX_ORGANIZATIONS } from "./ingestionStore";
import { assertOwned, requireMember } from "./lib/auth";
import { PARTICIPANTS_SOURCE, PY2024_SOURCE, ROSTER_SOURCE } from "./sources";

export type SnapshotSummary = {
  _id: Id<"sourceSnapshots">;
  status: Doc<"sourceSnapshots">["status"];
  createdAt: number;
  activatedAt: number | null;
  provenanceKind: "original" | "sanitized_fixture";
  originalSha256: string | null;
  inputSha256: string | null;
  expectedSha256: string;
  sourceUrl: string;
  periodStart: string;
  periodEnd: string;
  parserVersion: string;
  schemaHash: string | null;
  bytes: number | null;
  retrievedAt: number | null;
  rowsRead: number | null;
  accepted: number | null;
  rejected: number | null;
  duplicate: number | null;
  nonRecord: number | null;
  records: number | null;
  failureKind: Doc<"sourceSnapshots">["failureKind"] | null;
  failureCode: string | null;
  failureMessage: string | null;
  activationUsage: Doc<"sourceSnapshots">["activationUsage"] | null;
};

const summarize = (s: Doc<"sourceSnapshots">): SnapshotSummary => ({
  _id: s._id,
  status: s.status,
  createdAt: s.createdAt,
  activatedAt: s.activatedAt ?? null,
  provenanceKind: s.provenance.kind,
  originalSha256: s.provenance.kind === "sanitized_fixture" ? s.provenance.originalSha256 : null,
  inputSha256: s.inputSha256 ?? null,
  expectedSha256: s.expectedSha256,
  sourceUrl: s.sourceUrl,
  periodStart: s.periodStart,
  periodEnd: s.periodEnd,
  parserVersion: s.parserVersion,
  schemaHash: s.schemaHash ?? null,
  bytes: s.bytes ?? null,
  retrievedAt: s.retrievedAt ?? null,
  rowsRead: s.rowsRead ?? null,
  accepted: s.accepted ?? null,
  rejected: s.rejected ?? null,
  duplicate: s.duplicate ?? null,
  nonRecord: s.nonRecord ?? null,
  records: s.records ?? null,
  failureKind: s.failureKind ?? null,
  failureCode: s.failureCode ?? null,
  failureMessage: s.failureMessage ?? null,
  activationUsage: s.activationUsage ?? null,
});

/** Import history, newest first. */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }): Promise<SnapshotSummary[]> => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("sourceSnapshots")
      .withIndex("by_workspace_dataset", (q) =>
        q.eq("workspaceId", workspaceId).eq("datasetKey", ROSTER_SOURCE.datasetKey),
      )
      .order("desc")
      .take(50);
    return rows.map(summarize);
  },
});

/** One snapshot with its sanitized rejection report (row number, ID token, column, reason code). */
export const get = query({
  args: { workspaceId: v.id("workspaces"), snapshotId: v.id("sourceSnapshots") },
  handler: async (
    ctx,
    args,
  ): Promise<{
    snapshot: SnapshotSummary;
    rejections: {
      rowNumber: number;
      acoId: string | null;
      issues: { column: string | null; reason: string }[];
    }[];
    rejectionsShown: number;
  }> => {
    await requireMember(ctx, args.workspaceId);
    const snapshot = assertOwned(await ctx.db.get(args.snapshotId), args.workspaceId);
    const rejections = await ctx.db
      .query("importRejections")
      .withIndex("by_snapshot", (q) => q.eq("snapshotId", snapshot._id))
      .take(200);
    return {
      snapshot: summarize(snapshot),
      rejections: rejections.map((r) => ({
        rowNumber: r.rowNumber,
        acoId: r.acoId,
        issues: r.issues,
      })),
      rejectionsShown: rejections.length,
    };
  },
});

export type DatasetOverview = {
  datasetKey: string;
  pinnedSha256: string;
  sourceUrl: string;
  activeSnapshot: SnapshotSummary | null;
  version: number;
  activeOrganizations: number;
  historicalOnlyOrganizations: number;
};

export const overview = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }): Promise<DatasetOverview> => {
    await requireMember(ctx, workspaceId);
    const state = await ctx.db
      .query("datasetState")
      .withIndex("by_workspace_dataset", (q) =>
        q.eq("workspaceId", workspaceId).eq("datasetKey", ROSTER_SOURCE.datasetKey),
      )
      .unique();
    const active = state?.activeSnapshotId ? await ctx.db.get(state.activeSnapshotId) : null;
    const count = async (status: "active" | "historical_only") =>
      (
        await ctx.db
          .query("organizations")
          .withIndex("by_workspace_status_name", (q) =>
            q.eq("workspaceId", workspaceId).eq("rosterStatus", status),
          )
          .take(MAX_ORGANIZATIONS + 1)
      ).length;
    return {
      datasetKey: ROSTER_SOURCE.datasetKey,
      pinnedSha256: ROSTER_SOURCE.pinnedSha256,
      sourceUrl: ROSTER_SOURCE.url,
      activeSnapshot: active ? summarize(active) : null,
      version: state?.version ?? 0,
      activeOrganizations: await count("active"),
      historicalOnlyOrganizations: await count("historical_only"),
    };
  },
});

export type EnrichmentDataset = {
  datasetKey: "mssp_py2024_results" | "mssp_participants";
  label: string;
  period: string;
  pinnedSha256: string;
  sourceUrl: string;
  activeSnapshot: SnapshotSummary | null;
  latestSnapshot: SnapshotSummary | null;
};

const ENRICHMENT = [
  { source: PY2024_SOURCE, label: "Financial and quality results, PY2024", period: "PY2024" },
  { source: PARTICIPANTS_SOURCE, label: "ACO participants (legal names), 2026", period: "2026" },
] as const;

/** Status of the scoring datasets beyond the roster. Bounded: two indexed reads per dataset. */
export const enrichmentOverview = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }): Promise<EnrichmentDataset[]> => {
    await requireMember(ctx, workspaceId);
    const out: EnrichmentDataset[] = [];
    for (const { source, label, period } of ENRICHMENT) {
      const state = await ctx.db
        .query("datasetState")
        .withIndex("by_workspace_dataset", (q) =>
          q.eq("workspaceId", workspaceId).eq("datasetKey", source.datasetKey),
        )
        .unique();
      const active = state?.activeSnapshotId ? await ctx.db.get(state.activeSnapshotId) : null;
      const latest = await ctx.db
        .query("sourceSnapshots")
        .withIndex("by_workspace_dataset", (q) =>
          q.eq("workspaceId", workspaceId).eq("datasetKey", source.datasetKey),
        )
        .order("desc")
        .first();
      out.push({
        datasetKey: source.datasetKey,
        label,
        period,
        pinnedSha256: source.pinnedSha256,
        sourceUrl: source.url,
        activeSnapshot: active ? summarize(active) : null,
        latestSnapshot: latest ? summarize(latest) : null,
      });
    }
    return out;
  },
});
