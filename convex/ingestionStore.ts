import { vWorkflowId } from "@convex-dev/workflow";
import { vResultValidator } from "@convex-dev/workpool";
import { v } from "convex/values";
import { appendNameHistory } from "../domain/identity";
import type { RosterCell } from "../domain/roster/parse";
import { isReconciled } from "../domain/roster/parse";
import { summarizeRosterRecord } from "../domain/roster/summary";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { audit } from "./lib/auth";
import { cellsValidator, failureKindValidator, issuesValidator } from "./lib/validators";

/** Operation limits (Convex transaction limits are 32,000 documents scanned and 16,000 written). */
export const MAX_ROSTER_RECORDS = 5_000;
export const MAX_ORGANIZATIONS = 10_000;
const SYSTEM_ACTOR = "system:import";

export const beginStaging = internalMutation({
  args: { snapshotId: v.id("sourceSnapshots") },
  handler: async (ctx, { snapshotId }): Promise<{ proceed: boolean }> => {
    const snapshot = await ctx.db.get(snapshotId);
    // Stale or obsolete workers do nothing: only a snapshot still in staging may be (re)staged.
    if (snapshot?.status !== "staging") return { proceed: false };
    // A retried step starts from a clean slate, so retries never duplicate business records.
    const records = await ctx.db
      .query("sourceRecords")
      .withIndex("by_snapshot_key", (q) => q.eq("snapshotId", snapshotId))
      .take(MAX_ROSTER_RECORDS + 1);
    for (const record of records) await ctx.db.delete(record._id);
    const rejections = await ctx.db
      .query("importRejections")
      .withIndex("by_snapshot", (q) => q.eq("snapshotId", snapshotId))
      .take(MAX_ROSTER_RECORDS + 1);
    for (const rejection of rejections) await ctx.db.delete(rejection._id);
    return { proceed: true };
  },
});

export const getSnapshotForImport = internalQuery({
  args: { snapshotId: v.id("sourceSnapshots") },
  handler: async (ctx, { snapshotId }) => {
    const snapshot = await ctx.db.get(snapshotId);
    if (!snapshot) return null;
    return {
      status: snapshot.status,
      sourceUrl: snapshot.sourceUrl,
      expectedSha256: snapshot.expectedSha256,
      datasetKey: snapshot.datasetKey,
    };
  },
});

export const stageChunk = internalMutation({
  args: {
    snapshotId: v.id("sourceSnapshots"),
    records: v.array(
      v.object({
        rowKey: v.string(),
        rowNumber: v.number(),
        rowHash: v.string(),
        cells: cellsValidator,
      }),
    ),
  },
  handler: async (ctx, { snapshotId, records }): Promise<{ staged: number }> => {
    const snapshot = await ctx.db.get(snapshotId);
    if (snapshot?.status !== "staging") return { staged: 0 };
    let staged = 0;
    for (const record of records) {
      const existing = await ctx.db
        .query("sourceRecords")
        .withIndex("by_snapshot_key", (q) =>
          q.eq("snapshotId", snapshotId).eq("rowKey", record.rowKey),
        )
        .first();
      if (existing) continue; // idempotent: a repeated chunk adds nothing
      await ctx.db.insert("sourceRecords", {
        workspaceId: snapshot.workspaceId,
        snapshotId,
        ...record,
      });
      staged += 1;
    }
    return { staged };
  },
});

export const recordRejections = internalMutation({
  args: {
    snapshotId: v.id("sourceSnapshots"),
    rejections: v.array(
      v.object({
        rowNumber: v.number(),
        acoId: v.union(v.string(), v.null()),
        issues: issuesValidator,
      }),
    ),
  },
  handler: async (ctx, { snapshotId, rejections }): Promise<void> => {
    const snapshot = await ctx.db.get(snapshotId);
    if (snapshot?.status !== "staging") return;
    for (const rejection of rejections) {
      const existing = await ctx.db
        .query("importRejections")
        .withIndex("by_snapshot", (q) =>
          q.eq("snapshotId", snapshotId).eq("rowNumber", rejection.rowNumber),
        )
        .first();
      if (!existing) {
        await ctx.db.insert("importRejections", {
          workspaceId: snapshot.workspaceId,
          snapshotId,
          ...rejection,
        });
      }
    }
  },
});

export const finalizeStaging = internalMutation({
  args: {
    snapshotId: v.id("sourceSnapshots"),
    inputSha256: v.string(),
    schemaHash: v.string(),
    bytes: v.number(),
    retrievedAt: v.number(),
    rowsRead: v.number(),
    accepted: v.number(),
    rejected: v.number(),
    duplicate: v.number(),
    nonRecord: v.number(),
    records: v.number(),
  },
  handler: async (ctx, args): Promise<{ outcome: "staged" | "failed_validation" | "ignored" }> => {
    const snapshot = await ctx.db.get(args.snapshotId);
    if (snapshot?.status !== "staging") return { outcome: "ignored" };
    const { snapshotId, ...fields } = args;
    const counts = {
      rowsRead: args.rowsRead,
      accepted: args.accepted,
      rejected: args.rejected,
      duplicate: args.duplicate,
      nonRecord: args.nonRecord,
    };
    const stagedRecords = await ctx.db
      .query("sourceRecords")
      .withIndex("by_snapshot_key", (q) => q.eq("snapshotId", snapshotId))
      .take(MAX_ROSTER_RECORDS + 1);
    const stagedRejectedRows = (
      await ctx.db
        .query("importRejections")
        .withIndex("by_snapshot", (q) => q.eq("snapshotId", snapshotId))
        .take(MAX_ROSTER_RECORDS + 1)
    ).length;

    let failure: { code: string; message: string } | null = null;
    if (!isReconciled(counts)) {
      failure = { code: "counts_not_reconciled", message: "Row accounting does not add up." };
    } else if (stagedRecords.length !== args.records || stagedRejectedRows !== args.rejected) {
      failure = {
        code: "staged_count_mismatch",
        message: "Staged rows differ from the parsed counts.",
      };
    } else if (args.rejected > 0) {
      failure = {
        code: "record_rejections",
        message: `${args.rejected} record(s) failed validation; the previous snapshot stays active.`,
      };
    } else if (args.records > MAX_ROSTER_RECORDS) {
      failure = { code: "too_many_records", message: "Dataset exceeds the supported size." };
    }
    await ctx.db.patch(snapshotId, {
      ...fields,
      status: failure ? "failed" : "validated",
      ...(failure
        ? {
            failureKind: "validation" as const,
            failureCode: failure.code,
            failureMessage: failure.message,
          }
        : {}),
    });
    if (failure) {
      await audit(
        ctx,
        snapshot.workspaceId,
        SYSTEM_ACTOR,
        "import.failed",
        snapshotId,
        failure.code,
      );
      return { outcome: "failed_validation" };
    }
    return { outcome: "staged" };
  },
});

export const failSnapshot = internalMutation({
  args: {
    snapshotId: v.id("sourceSnapshots"),
    kind: failureKindValidator,
    code: v.string(),
    message: v.string(),
  },
  handler: async (ctx, { snapshotId, kind, code, message }): Promise<void> => {
    const snapshot = await ctx.db.get(snapshotId);
    if (!snapshot || (snapshot.status !== "staging" && snapshot.status !== "validated")) return;
    await ctx.db.patch(snapshotId, {
      status: "failed",
      failureKind: kind,
      failureCode: code,
      failureMessage: message.slice(0, 300),
    });
    await audit(ctx, snapshot.workspaceId, SYSTEM_ACTOR, "import.failed", snapshotId, code);
  },
});

/**
 * Atomic activation. One transaction: compare-and-set the dataset pointer, upsert organizations,
 * mark absent organizations historical_only, supersede the previous snapshot. Either everything
 * commits or nothing does, so a reader never sees partially published membership.
 */
export const activateSnapshot = internalMutation({
  args: { snapshotId: v.id("sourceSnapshots") },
  handler: async (
    ctx,
    { snapshotId },
  ): Promise<{
    outcome: "activated" | "already_active" | "conflict" | "not_validated" | "integrity_error";
  }> => {
    const snapshot = await ctx.db.get(snapshotId);
    if (!snapshot) return { outcome: "not_validated" };
    if (snapshot.status === "active") return { outcome: "already_active" }; // retried step
    if (snapshot.status !== "validated") return { outcome: "not_validated" };

    const state = await ctx.db
      .query("datasetState")
      .withIndex("by_workspace_dataset", (q) =>
        q.eq("workspaceId", snapshot.workspaceId).eq("datasetKey", snapshot.datasetKey),
      )
      .unique();
    const currentActive = state?.activeSnapshotId ?? null;
    if (currentActive !== snapshot.baseSnapshotId) {
      await ctx.db.patch(snapshotId, {
        status: "failed",
        failureKind: "conflict",
        failureCode: "CONFLICT",
        failureMessage: "Another import changed the active snapshot first. Retry the import.",
      });
      await audit(ctx, snapshot.workspaceId, SYSTEM_ACTOR, "import.conflict", snapshotId);
      return { outcome: "conflict" };
    }

    const records = await ctx.db
      .query("sourceRecords")
      .withIndex("by_snapshot_key", (q) => q.eq("snapshotId", snapshotId))
      .take(MAX_ROSTER_RECORDS + 1);
    if (
      records.length !== (snapshot.records ?? snapshot.accepted) ||
      records.length > MAX_ROSTER_RECORDS
    ) {
      await ctx.db.patch(snapshotId, {
        status: "failed",
        failureKind: "validation",
        failureCode: "integrity_error",
        failureMessage: "Staged record count does not match the validated count.",
      });
      return { outcome: "integrity_error" };
    }

    const now = Date.now();
    if (snapshot.datasetKey === "mssp_roster") {
      const existing = await ctx.db
        .query("organizations")
        .withIndex("by_workspace_key", (q) =>
          q.eq("workspaceId", snapshot.workspaceId).eq("namespace", "mssp"),
        )
        .take(MAX_ORGANIZATIONS + 1);
      const byId = new Map<string, Doc<"organizations">>(
        existing.map((org) => [org.externalId, org]),
      );
      const seen = new Set<string>();

      for (const record of records) {
        const summary = summarizeRosterRecord(record.cells as RosterCell[]);
        seen.add(summary.externalId);
        const facets = {
          name: summary.name,
          states: summary.states,
          track: summary.track,
          basicLevel: summary.basicLevel,
          agreementPeriodNum: summary.agreementPeriodNum,
          aip: summary.aip,
          pss: summary.pss,
          rosterStatus: "active" as const,
          lastRosterSnapshotId: snapshotId,
          updatedAt: now,
        };
        const org = byId.get(summary.externalId);
        if (org) {
          const history = appendNameHistory(org.nameHistory, summary.name, snapshotId);
          await ctx.db.patch(org._id, {
            ...facets,
            nameHistory: history as { name: string; snapshotId: Id<"sourceSnapshots"> }[],
          });
        } else {
          await ctx.db.insert("organizations", {
            workspaceId: snapshot.workspaceId,
            namespace: "mssp",
            externalId: summary.externalId,
            nameHistory: [{ name: summary.name, snapshotId }],
            createdAt: now,
            ...facets,
          });
        }
      }
      // Organizations known from earlier rosters but absent from this fully validated one.
      // (Rejected records never reach here: any rejection blocks activation entirely.)
      for (const org of existing) {
        if (!seen.has(org.externalId) && org.rosterStatus === "active") {
          await ctx.db.patch(org._id, { rosterStatus: "historical_only", updatedAt: now });
        }
      }
    }

    if (snapshot.baseSnapshotId) {
      const previous = await ctx.db.get(snapshot.baseSnapshotId);
      if (previous && previous.status === "active")
        await ctx.db.patch(previous._id, { status: "superseded" });
    }
    // Measured before the final two small writes below (snapshot status and dataset pointer).
    const metrics = await ctx.meta.getTransactionMetrics();
    const activationUsage = {
      documentsRead: metrics.documentsRead.used,
      documentsWritten: metrics.documentsWritten.used,
      databaseQueries: metrics.databaseQueries.used,
      bytesRead: metrics.bytesRead.used,
      bytesWritten: metrics.bytesWritten.used,
    };
    await ctx.db.patch(snapshotId, { status: "active", activatedAt: now, activationUsage });
    if (state) {
      await ctx.db.patch(state._id, {
        activeSnapshotId: snapshotId,
        version: state.version + 1,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("datasetState", {
        workspaceId: snapshot.workspaceId,
        datasetKey: snapshot.datasetKey,
        activeSnapshotId: snapshotId,
        version: 1,
        updatedAt: now,
      });
    }
    await audit(ctx, snapshot.workspaceId, SYSTEM_ACTOR, "import.activated", snapshotId);
    return { outcome: "activated" };
  },
});

/** Workflow completion handler: a step failure after retries exhausts becomes an operational failure. */
export const onImportComplete = internalMutation({
  args: {
    workflowId: vWorkflowId,
    result: vResultValidator,
    context: v.object({ snapshotId: v.id("sourceSnapshots") }),
  },
  handler: async (ctx, { result, context }): Promise<void> => {
    if (result.kind === "success") return;
    const snapshot = await ctx.db.get(context.snapshotId);
    if (!snapshot || (snapshot.status !== "staging" && snapshot.status !== "validated")) return;
    await ctx.db.patch(context.snapshotId, {
      status: "failed",
      failureKind: "operational",
      failureCode: result.kind === "canceled" ? "workflow_canceled" : "workflow_failed",
      failureMessage:
        result.kind === "canceled"
          ? "The import was canceled."
          : "A transient operational failure persisted after retries. The previous snapshot is unchanged.",
    });
    await audit(
      ctx,
      snapshot.workspaceId,
      SYSTEM_ACTOR,
      "import.failed",
      context.snapshotId,
      result.kind,
    );
  },
});
