"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ShortlistPage } from "../../_components/HubViews";
import { ShortlistBatch } from "../../_components/ShortlistBatch";
import { useWorkspace } from "../../_components/Workspace";

export default function Page() {
  const ws = useWorkspace();
  const toggle = useMutation(api.workspaceViews.toggleShortlist);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const rows = useQuery(api.workspaceViews.shortlistList, { workspaceId: ws.workspaceId });
  if (!rows)
    return (
      <p className="muted" role="status">
        Loading shortlist…
      </p>
    );
  return (
    <ShortlistPage
      rows={rows.map((r) => ({ ...r, organizationId: String(r.organizationId) }))}
      links={{ base: "/prospects", by: "organizationId" }}
      prospectsHref="/prospects"
      batch={{
        selected,
        onToggle: (id) =>
          setSelected((cur) => {
            const next = new Set(cur);
            if (!next.delete(id)) next.add(id);
            return next;
          }),
        controls: (
          <ShortlistBatch
            selected={[...selected]}
            names={Object.fromEntries(rows.map((r) => [String(r.organizationId), r.name]))}
            onDone={() => setSelected(new Set())}
          />
        ),
      }}
      onRemove={(r) =>
        void toggle({
          workspaceId: ws.workspaceId,
          organizationId: r.organizationId as Id<"organizations">,
        })
      }
    />
  );
}
