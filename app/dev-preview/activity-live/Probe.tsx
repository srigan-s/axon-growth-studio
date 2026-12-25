"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { ActivityLive } from "../../_components/ActivityLive";
import type { ActivityView } from "../../_lib/view";

/**
 * Test harness: renders the real Agent activity component with the real Convex hooks against a client
 * that has no backend, with approved organizations present so the per-organization approval queries
 * are requested. A render loop in that code path throws here exactly as it does in the signed-in app.
 */
const ACTIVITY: ActivityView = {
  runs: [],
  drafts: [],
  approvals: [
    {
      id: "a1",
      organizationId: "org1",
      externalId: "A1001",
      name: "Example ACO One",
      approvedAt: 2,
      revokedAt: null,
    },
    {
      id: "a2",
      organizationId: "org2",
      externalId: "A1033",
      name: "Example ACO Two",
      approvedAt: 1,
      revokedAt: null,
    },
  ],
};

export function Probe() {
  const [client] = useState(() => new ConvexReactClient("http://127.0.0.1:9"));
  return (
    <ConvexProvider client={client}>
      <ActivityLive workspaceId={"ws1" as Id<"workspaces">} activity={ACTIVITY} />
    </ConvexProvider>
  );
}
