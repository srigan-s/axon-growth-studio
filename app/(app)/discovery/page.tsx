"use client";

import { useMutation, useQuery } from "convex/react";
import { useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DEFAULT_STRATEGY, type Strategy } from "../../../domain/discovery/strategy";
import type { ResearchGate } from "../../../domain/discovery/view";
import { DiscoveryView } from "../../_components/DiscoveryView";
import { QualificationStrategyEditor } from "../../_components/QualificationStrategyEditor";
import { errorMessage, useWorkspace } from "../../_components/Workspace";

const OUTCOME: Record<string, string | null> = {
  created: null,
  same_request: "This request was already processed; showing that batch.",
  unchanged:
    "Nothing relevant changed since the last batch (strategy, reviews and research are the same), so no new batch was created.",
};

export default function Page() {
  const ws = useWorkspace();
  const [strategy, setStrategy] = useState<Strategy>(DEFAULT_STRATEGY);
  const inbox = useQuery(api.discovery.inbox, { workspaceId: ws.workspaceId });
  const budget = useQuery(api.research.budgetStatus, { workspaceId: ws.workspaceId });
  const qualification = useQuery(api.qualificationStrategy.active, { workspaceId: ws.workspaceId });
  const saveQualification = useMutation(api.qualificationStrategy.save);
  const resetQualification = useMutation(api.qualificationStrategy.reset);
  const runMutation = useMutation(api.discovery.run);
  const review = useMutation(api.discovery.review);
  // One key per click; a retry of the same click reuses it so it can never create two batches.
  const pending = useRef<string | null>(null);
  const gate: ResearchGate | null = budget
    ? {
        canStart: budget.canStart,
        reason: budget.blockedReason ? budget.blockedReason.replaceAll("_", " ") : null,
        restrictions: budget.restrictions,
        remainingMicros: budget.remainingMicros,
        reservePerRunMicros: budget.reservePerRunMicros,
        realRunsStarted: budget.realRunsStarted,
        realRunsLimit: budget.realRunsLimit,
      }
    : null;
  return (
    <DiscoveryView
      accountsBase=""
      inbox={inbox as never}
      strategy={strategy}
      onStrategy={setStrategy}
      qualificationEditor={
        <QualificationStrategyEditor
          state={qualification}
          onSave={async (dimensions, expectedRevision) => {
            try {
              await saveQualification({
                workspaceId: ws.workspaceId,
                expectedRevision,
                dimensions,
              });
            } catch (e) {
              throw new Error(errorMessage(e));
            }
          }}
          onReset={async (expectedRevision) => {
            try {
              await resetQualification({ workspaceId: ws.workspaceId, expectedRevision });
            } catch (e) {
              throw new Error(errorMessage(e));
            }
          }}
        />
      }
      gate={gate}
      orgHref={(r) => `/prospects/${r.key}`}
      onRun={async () => {
        pending.current ??= `disc-${crypto.randomUUID()}`;
        try {
          const r = await runMutation({
            workspaceId: ws.workspaceId,
            strategy,
            requestKey: pending.current,
          });
          pending.current = null;
          return OUTCOME[r.outcome] ?? null;
        } catch (e) {
          throw new Error(errorMessage(e));
        }
      }}
      onReview={async (row, decision, reasonCode) => {
        try {
          await review({
            workspaceId: ws.workspaceId,
            organizationId: row.key as Id<"organizations">,
            decision,
            ...(reasonCode ? { reasonCode } : {}),
            ...(row.item ? { batchId: row.item.batchId as Id<"discoveryBatches"> } : {}),
          });
        } catch (e) {
          throw new Error(errorMessage(e));
        }
      }}
    />
  );
}
