"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { ResearchHub } from "../../_components/HubViews";
import { useWorkspace } from "../../_components/Workspace";

export default function Page() {
  const ws = useWorkspace();
  const activity = useQuery(api.workspaceViews.activity, { workspaceId: ws.workspaceId });
  const budget = useQuery(api.research.budgetStatus, { workspaceId: ws.workspaceId });
  if (!activity || !budget)
    return (
      <p className="muted" role="status">
        Loading research…
      </p>
    );
  return (
    <ResearchHub
      activity={activity}
      links={{ base: "/prospects", by: "organizationId" }}
      budget={budget}
    />
  );
}
