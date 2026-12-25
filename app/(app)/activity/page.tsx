"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { ActivityLive } from "../../_components/ActivityLive";
import { useWorkspace } from "../../_components/Workspace";

export default function Page() {
  const ws = useWorkspace();
  const activity = useQuery(api.workspaceViews.activity, { workspaceId: ws.workspaceId });
  if (!activity)
    return (
      <p className="muted" role="status">
        Loading agent activity…
      </p>
    );
  return <ActivityLive workspaceId={ws.workspaceId} activity={activity} />;
}
