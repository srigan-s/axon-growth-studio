"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { OutreachHub } from "../../_components/HubViews";
import { useWorkspace } from "../../_components/Workspace";

export default function Page() {
  const ws = useWorkspace();
  const data = useQuery(api.workspaceViews.outreachHub, { workspaceId: ws.workspaceId });
  if (!data)
    return (
      <p className="muted" role="status">
        Loading outreach…
      </p>
    );
  return (
    <OutreachHub
      data={{
        ...data,
        drafts: data.drafts.map((d) => ({
          ...d,
          organizationId: d.organizationId ? String(d.organizationId) : null,
        })),
      }}
      links={{ base: "/prospects", by: "organizationId" }}
      researchHref="/research"
    />
  );
}
