import { sha256Hex } from "../hash";
import { canonicalStrategy, type Strategy } from "./strategy";

/**
 * Selection identity of a discovery request (Block H3). Two requests with the same selection key
 * would pick the same candidates, so the second returns the existing batch instead of creating a
 * duplicate. It changes whenever anything that can change the result changes: the strategy, the
 * policy version, the active source snapshots, any research completion, or any review decision.
 * Request idempotency (a retried click) is a separate key supplied by the caller.
 */
export async function selectionKeyOf(input: {
  strategy: Strategy;
  policyVersion: string;
  snapshotIds: readonly string[];
  /** One entry per reviewed account: "<orgId>:<state>:<changedAt>". */
  reviewMarks: readonly string[];
  /** One entry per researched account: "<orgId>:<lastCompletedAt>:<lastAttemptStatus>". */
  researchMarks: readonly string[];
}): Promise<string> {
  const text = JSON.stringify([
    canonicalStrategy(input.strategy),
    input.policyVersion,
    [...input.snapshotIds].sort(),
    [...input.reviewMarks].sort(),
    [...input.researchMarks].sort(),
  ]);
  return sha256Hex(text);
}
