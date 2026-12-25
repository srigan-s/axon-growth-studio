"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { OverviewPage } from "../../_components/OverviewPage";
import { useWorkspace } from "../../_components/Workspace";
import { accountsRoutes } from "../../_lib/accountsRoutes";
import type { PeopleOverview } from "../../_lib/dashboardView";

export default function Page() {
  const ws = useWorkspace();
  const data = useQuery(api.workspaceViews.overview, { workspaceId: ws.workspaceId });
  const people = useQuery(api.network.peopleOverview, { workspaceId: ws.workspaceId });
  const credits = useQuery(api.leadership.budgetStatus, { workspaceId: ws.workspaceId });
  if (!data || !people || !credits)
    return (
      <p className="muted" role="status">
        Loading overview…
      </p>
    );
  return (
    <OverviewPage
      data={{
        ...data,
        pending: data.pending.map((p) => ({ ...p, organizationId: String(p.organizationId) })),
        recent: data.recent.map((p) => ({ ...p, organizationId: String(p.organizationId) })),
        shortlistPreview: data.shortlistPreview.map((p) => ({
          ...p,
          organizationId: String(p.organizationId),
        })),
      }}
      orgHref={(o) => `/prospects/${o.organizationId}`}
      {...accountsRoutes("")}
      recentActivity={data.recentActivity}
      activityHref="/activity"
      hrefs={{ research: "/research", outreach: "/outreach", shortlist: "/shortlist" }}
      people={{
        ...people,
        next: Object.fromEntries(
          Object.entries(people.next).map(([k, b]) => [
            k,
            {
              count: b.count,
              items: b.items.map((i) => ({ ...i, organizationId: String(i.organizationId) })),
            },
          ]),
        ) as PeopleOverview["next"],
      }}
      credits={credits}
    />
  );
}
