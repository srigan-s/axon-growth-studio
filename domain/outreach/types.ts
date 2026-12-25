/** Human-editable outreach content. Factual sections of the brief are assembled deterministically. */
export type OutreachContent = {
  subject: string;
  body: string;
  discoveryQuestions: string[];
};

/** What the approval is bound to: if any of this changes, an approval is stale. */
export type EvidenceFingerprint = {
  researchRunId: string | null;
  policyVersion: string;
  numerator: number;
  coverage: number;
  /**
   * Status of every dimension (see dimensionKeyOf). The aggregates above can coincide for different
   * outcomes (for example Need Moderate against Readiness plus Timing Moderate), so a change to any
   * single dimension must be visible on its own.
   */
  dimensions: string;
  /** Identity of the eligible evidence facts: a change in what qualifies invalidates approvals. */
  eligibleKey: string;
};

/** "need:strong,financial:moderate,readiness:u,..." in the qualification's dimension order; u = unknown. */
export const dimensionKeyOf = (
  dimensions: readonly { key: string; status: string | null }[],
): string => dimensions.map((d) => `${d.key}:${d.status ?? "u"}`).join(",");

export const fingerprintKey = (f: EvidenceFingerprint): string =>
  `${f.researchRunId ?? "none"}|${f.policyVersion}|${f.numerator}|${f.coverage}|${f.dimensions}|${f.eligibleKey}`;

export type ApprovalState =
  | { state: "none" }
  | { state: "approved"; approvalId: string; approvedAt: number; approvedBy: string }
  | {
      state: "stale";
      approvalId: string;
      approvedAt: number;
      reasons: ("content_changed" | "evidence_changed")[];
    };

/** Pure staleness rule used at read time; nothing is cached, so it cannot drift. */
export function approvalState(
  latest: {
    id: string;
    contentHash: string;
    fingerprint: string;
    approvedAt: number;
    approvedBy: string;
    revoked: boolean;
  } | null,
  current: { contentHash: string; fingerprint: string },
): ApprovalState {
  if (!latest || latest.revoked) return { state: "none" };
  const reasons: ("content_changed" | "evidence_changed")[] = [];
  if (latest.contentHash !== current.contentHash) reasons.push("content_changed");
  if (latest.fingerprint !== current.fingerprint) reasons.push("evidence_changed");
  if (reasons.length > 0) {
    return { state: "stale", approvalId: latest.id, approvedAt: latest.approvedAt, reasons };
  }
  return {
    state: "approved",
    approvalId: latest.id,
    approvedAt: latest.approvedAt,
    approvedBy: latest.approvedBy,
  };
}
