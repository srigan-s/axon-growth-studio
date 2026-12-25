"use client";

import { useQuery } from "convex/react";
import { useParams, useSearchParams } from "next/navigation";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { Cell } from "../../../../domain/values";
import { LiveOrgView } from "../../../_components/LiveOrgView";
import { parseTab } from "../../../_components/StageNav";
import { useWorkspace } from "../../../_components/Workspace";
import type { DetailView } from "../../../_lib/view";

export default function OrganizationPage() {
  const ws = useWorkspace();
  const { id } = useParams<{ id: string }>();
  const tabParam = useSearchParams().get("tab");
  const tab = parseTab(tabParam);
  const organizationId = id as Id<"organizations">;
  // An unknown or foreign id makes the query throw NOT_FOUND, handled by ../error.tsx.
  const data = useQuery(api.organizations.get, { workspaceId: ws.workspaceId, organizationId });
  // LiveOrgView reads these three queries once the organization has loaded, which made the page wait
  // for two round trips in series. Subscribing here starts them in parallel with the one above;
  // Convex shares a subscription between identical query + arguments, so LiveOrgView reads the same
  // results with no extra query and no change to what is authorized or returned.
  useQuery(api.research.listForOrganization, { workspaceId: ws.workspaceId, organizationId });
  useQuery(api.outreach.getForOrganization, { workspaceId: ws.workspaceId, organizationId });
  useQuery(api.workspaceViews.activity, { workspaceId: ws.workspaceId, organizationId });
  if (data === undefined) {
    return (
      <p className="muted" role="status">
        Loading organization…
      </p>
    );
  }
  const detail: DetailView = {
    organization: {
      ...data.organization,
      key: data.organization._id,
      nameHistory: data.organization.nameHistory.map((h) => ({ name: h.name })),
    },
    source: data.source,
    observations: data.observations.map((o) => ({ column: o.column, cell: o.cell as Cell })),
    qualification: data.qualification,
    participants: data.participants,
    citations: data.citations,
  };
  return <LiveOrgView detail={detail} organizationId={organizationId} tab={tab} />;
}
