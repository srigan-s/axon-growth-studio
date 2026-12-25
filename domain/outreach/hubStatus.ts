/**
 * Approval status of the newest draft of one organization, as the Outreach hub shows it.
 *
 * "unchecked" means the server did not evaluate the draft (it fell outside the bounded evaluation
 * window), so nothing is known about its approval. It is never treated as approved.
 */
export type DraftApproval = "approved" | "stale" | "none" | "unchecked";
export type HubStatus = "approved" | "stale" | "review" | "unchecked";

export function hubStatus(state: DraftApproval | undefined): HubStatus {
  switch (state) {
    case "approved":
      return "approved";
    case "stale":
      return "stale";
    case "none":
      return "review";
    default:
      return "unchecked";
  }
}

/** Maximum number of organizations whose approval state is evaluated per query. */
export const APPROVAL_CHECK_LIMIT = 25;
/** Newest drafts read per query to find those organizations. */
export const APPROVAL_DRAFT_WINDOW = 60;
