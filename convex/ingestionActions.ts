"use node";
import { v } from "convex/values";
import { isDatasetKey, parseDatasetCsv } from "../domain/datasets";
import { sha256Hex } from "../domain/hash";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { fetchBounded, PermanentFetchError } from "./lib/fetchBounded";
import { SOURCES } from "./sources";

const STAGE_CHUNK = 100;
const REJECTION_CHUNK = 200;

type StageOutcome = "staged" | "failed_validation" | "failed_source" | "ignored";

/**
 * Workflow step. Contract with the Convex Workflow retry policy:
 *  - transient problems (network, timeout, 429, 5xx) THROW, so the workflow retries the step;
 *  - source problems (hash mismatch, malformed CSV, rejected records, permanent HTTP errors) are
 *    recorded on the snapshot and RETURNED, so they are never retried.
 * Passing only the snapshot ID keeps workflow journal payloads small (D22).
 */
export const fetchAndStage = internalAction({
  args: { snapshotId: v.id("sourceSnapshots") },
  handler: async (ctx, { snapshotId }): Promise<{ outcome: StageOutcome }> => {
    const info = await ctx.runQuery(internal.ingestionStore.getSnapshotForImport, { snapshotId });
    if (info?.status !== "staging") return { outcome: "ignored" };
    if (!isDatasetKey(info.datasetKey)) {
      await ctx.runMutation(internal.ingestionStore.failSnapshot, {
        snapshotId,
        kind: "operational",
        code: "unknown_dataset",
        message: "Unregistered dataset.",
      });
      return { outcome: "failed_source" };
    }
    const source = SOURCES[info.datasetKey];
    const begin = await ctx.runMutation(internal.ingestionStore.beginStaging, { snapshotId });
    if (!begin.proceed) return { outcome: "ignored" };

    let bytes: Uint8Array;
    try {
      bytes = await fetchBounded(info.sourceUrl, {
        allowedHosts: source.allowedHosts,
        maxBytes: source.maxBytes,
        timeoutMs: source.timeoutMs,
        maxRedirects: source.maxRedirects,
      });
    } catch (error) {
      if (error instanceof PermanentFetchError) {
        await ctx.runMutation(internal.ingestionStore.failSnapshot, {
          snapshotId,
          kind: "operational",
          code: error.code,
          message: error.message,
        });
        return { outcome: "failed_source" };
      }
      throw error; // transient: let the workflow retry
    }

    const inputSha256 = await sha256Hex(bytes);
    if (inputSha256 !== info.expectedSha256) {
      await ctx.runMutation(internal.ingestionStore.failSnapshot, {
        snapshotId,
        kind: "validation",
        code: "hash_mismatch",
        message: "Downloaded bytes do not match the expected SHA-256.",
      });
      return { outcome: "failed_validation" };
    }

    const parsed = await parseDatasetCsv(info.datasetKey, bytes);
    if (!parsed.ok) {
      await ctx.runMutation(internal.ingestionStore.failSnapshot, {
        snapshotId,
        kind: "validation",
        code: parsed.failure.code,
        message: parsed.failure.message,
      });
      return { outcome: "failed_validation" };
    }

    for (let i = 0; i < parsed.records.length; i += STAGE_CHUNK) {
      await ctx.runMutation(internal.ingestionStore.stageChunk, {
        snapshotId,
        records: parsed.records.slice(i, i + STAGE_CHUNK).map((record) => ({
          rowKey: record.acoId,
          rowNumber: record.rowNumber,
          rowHash: record.rowHash,
          cells: record.cells,
        })),
      });
    }
    for (let i = 0; i < parsed.rejections.length; i += REJECTION_CHUNK) {
      await ctx.runMutation(internal.ingestionStore.recordRejections, {
        snapshotId,
        rejections: parsed.rejections.slice(i, i + REJECTION_CHUNK),
      });
    }
    const counts = parsed.counts;
    const result = await ctx.runMutation(internal.ingestionStore.finalizeStaging, {
      snapshotId,
      inputSha256,
      schemaHash: parsed.schemaHash,
      bytes: bytes.byteLength,
      retrievedAt: Date.now(),
      ...counts,
      records: parsed.records.length,
    });
    return { outcome: result.outcome === "staged" ? "staged" : "failed_validation" };
  },
});
