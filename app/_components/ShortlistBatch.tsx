"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { BatchControls, type BatchResult } from "./ShortlistBatchControls";
import { errorMessage, useWorkspace } from "./Workspace";

/** Live wiring: the real budget query and the `startDiscovery` mutation. */
export function ShortlistBatch({
  selected,
  names,
  onDone,
}: {
  selected: string[];
  names: Record<string, string>;
  onDone: () => void;
}) {
  const ws = useWorkspace();
  const budget = useQuery(api.leadership.budgetStatus, { workspaceId: ws.workspaceId });
  const startDiscovery = useMutation(api.leadership.startDiscovery);
  if (!(ws.isAdmin || ws.roles.includes("analyst"))) return null;
  if (budget === undefined) return <span className="muted">Loading credits…</span>;
  const start = async (refresh: boolean, requestKey: string): Promise<BatchResult> => {
    try {
      const r = await startDiscovery({
        workspaceId: ws.workspaceId,
        organizationIds: selected as Id<"organizations">[],
        requestKey,
        ...(refresh ? { refresh: true } : {}),
      });
      if (!r.ok) {
        return {
          error: "Another search is already running for this workspace. Wait for it to finish.",
        };
      }
      return {
        outcome: r.runs.map((x) => ({
          organizationId: String(x.organizationId),
          status: x.status,
          errorCode: x.errorCode,
        })),
      };
    } catch (e) {
      return { error: errorMessage(e) };
    }
  };
  return (
    <BatchControls
      selected={selected}
      names={names}
      budget={budget}
      start={start}
      onDone={onDone}
    />
  );
}
