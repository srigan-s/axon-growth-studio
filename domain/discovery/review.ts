/**
 * Account review state (Block H4). A reviewer's decision is independent of qualification: a
 * dismissed organization can still have a high observed fit.
 *
 * Source of truth: the `accountStates` row (current) derived from the append-only `accountReviews`
 * log. A legacy shortlist row with no state row counts as Saved, so pre-existing shortlists keep
 * working with no destructive migration.
 */
export type ReviewState = "new" | "escalated" | "saved" | "dismissed";
export type Decision = "escalated" | "saved" | "dismissed" | "reopened";

export const DISMISS_REASONS = [
  { code: "outside_target_market", label: "Outside target market" },
  { code: "insufficient_evidence", label: "Insufficient evidence" },
  { code: "poor_timing", label: "Poor timing" },
  { code: "existing_relationship", label: "Existing relationship" },
  { code: "low_strategic_priority", label: "Low strategic priority" },
  { code: "other", label: "Other" },
] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number]["code"];
export const isDismissReason = (x: unknown): x is DismissReason =>
  DISMISS_REASONS.some((r) => r.code === x);

export const MAX_NOTE_LENGTH = 500;

export const stateAfter = (d: Decision): ReviewState => (d === "reopened" ? "new" : d);

/** Effective state of one organization. `state` is the accountStates row; `shortlisted` the legacy list. */
export function effectiveState(state: ReviewState | null, shortlisted: boolean): ReviewState {
  if (state !== null) return state;
  return shortlisted ? "saved" : "new";
}

/** Whether the organization belongs on the shortlist in this state. */
export const onShortlist = (s: ReviewState): boolean => s === "saved" || s === "escalated";

/**
 * The star control in Prospects: starred (saved or escalated) accounts are removed from the list and
 * return to review; anything else is saved. Starring a dismissed account is an explicit reviewer
 * action and saves it (the dismissal stays in the history).
 */
export const starDecision = (current: ReviewState): Decision =>
  onShortlist(current) ? "reopened" : "saved";

/** Allowed explicit decisions from each state. Same-state requests are no-ops, not errors. */
export function canDecide(from: ReviewState, d: Decision): boolean {
  if (stateAfter(d) === from) return true;
  switch (from) {
    case "new":
      return d === "escalated" || d === "saved" || d === "dismissed";
    case "saved":
      return d === "escalated" || d === "dismissed" || d === "reopened";
    case "escalated":
      return d === "saved" || d === "dismissed" || d === "reopened";
    case "dismissed":
      return d === "reopened" || d === "saved";
  }
}

export const REVIEW_LABEL: Record<ReviewState, string> = {
  new: "New",
  escalated: "Escalated",
  saved: "Saved",
  dismissed: "Dismissed",
};
