"use client";

import { useChangePulse } from "../_lib/usePulse";
import { Badge } from "./ui";

/**
 * Approval badge. It plays a brief confirmation only when the server starts reporting "approved"
 * after this badge was already on screen; never for the initial value, never for an unconfirmed click.
 */
export function ApprovalStateBadge({ state }: { state: "none" | "approved" | "stale" }) {
  const pulse = useChangePulse(state === "approved");
  if (state === "approved")
    return (
      <Badge tone="success" pulse={pulse}>
        Approved
      </Badge>
    );
  if (state === "stale") return <Badge tone="warning">Approval stale</Badge>;
  return <Badge>Not approved</Badge>;
}
