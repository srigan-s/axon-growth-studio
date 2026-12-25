"use client";

import { type RequestForQueries, useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { ActivityApproval, ActivityView, OutreachData } from "../_lib/view";
import { ActivityPanel, latestActivityApprovals } from "./ActivityPanel";
import styles from "./ActivityPanel.module.css";
import { PageHeader } from "./kit";

const NO_APPROVALS: ActivityApproval[] = [];

/**
 * Agent activity with the current approval state of each approved organization.
 *
 * `useQueries` keys its subscription on the identity of the request object, so the object must be
 * stable between renders: a new object on every render makes the hook call setState while rendering,
 * which React reports as "Too many re-renders". It is memoized on the `approvals` array, which
 * Convex keeps referentially stable until the result actually changes.
 */
export function ActivityLive({
  workspaceId,
  activity,
}: {
  workspaceId: Id<"workspaces">;
  activity: ActivityView;
}) {
  const approvals = activity.approvals ?? NO_APPROVALS;
  const requests = useMemo(() => {
    const out: RequestForQueries = {};
    for (const [organizationId, record] of latestActivityApprovals(approvals)) {
      if (record.revokedAt !== null) continue;
      out[organizationId] = {
        query: api.outreach.getForOrganization,
        args: { workspaceId, organizationId: organizationId as Id<"organizations"> },
      };
    }
    return out;
  }, [workspaceId, approvals]);
  const outreach = useQueries(requests);
  const approvalsByOrg: Record<string, OutreachData["approval"]> = {};
  for (const [organizationId, result] of Object.entries(outreach)) {
    const current: FunctionReturnType<typeof api.outreach.getForOrganization> | Error | undefined =
      result;
    if (current && !(current instanceof Error)) approvalsByOrg[organizationId] = current.approval;
  }
  return (
    <div className={styles.page}>
      <PageHeader title="Agent activity" eyebrow="Agent observability" />
      <ActivityPanel
        data={activity}
        orgHref={(o) => `/prospects/${o.organizationId}`}
        approvalsByOrg={approvalsByOrg}
        showOrg
      />
    </div>
  );
}
