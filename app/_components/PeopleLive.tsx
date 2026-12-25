"use client";

import { useMutation, useQuery } from "convex/react";
import { useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { friendlyNetworkError } from "../../domain/network/messages";
import type { IntrosViewData } from "../_lib/introsView";
import { networkPermissions } from "../_lib/introsView";
import {
  type BudgetView,
  credits,
  creditsLeft,
  discoveryState,
  estimateTenths,
  FRESH_DAYS,
  type PeopleViewData,
  type PersonView,
  type RunView,
} from "../_lib/peopleView";
import type { AddPersonResult, IntroActions } from "./IntroductionsSection";
import { PaidSearchNotice, type PeopleActions, PeopleTab } from "./PeopleTab";
import { Notice, Spinner } from "./ui";
import { errorMessage, useWorkspace } from "./Workspace";

/** A fresh 8-64 character key per user intent; reused on a retry of the same click so a replay is idempotent. */
const newKey = () => `ui-${crypto.randomUUID()}`;

export function PeopleLive({
  organizationId,
  externalId,
}: {
  organizationId: Id<"organizations">;
  externalId: string;
}) {
  const ws = useWorkspace();
  const peopleRaw = useQuery(api.leadership.listPeople, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const runsRaw = useQuery(api.leadership.listRuns, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const budget = useQuery(api.leadership.budgetStatus, { workspaceId: ws.workspaceId });
  const pathsRaw = useQuery(api.network.listPathsForOrganization, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const netRaw = useQuery(api.network.listNetworkPeople, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const connectionsRaw = useQuery(api.network.listConnections, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const addMember = useMutation(api.network.addBeaconMember);
  const addIntermediary = useMutation(api.network.addIntermediary);
  const addEdge = useMutation(api.network.addEdge);
  const replaceEdge = useMutation(api.network.replaceEdge);
  const endEdge = useMutation(api.network.endEdge);
  const confirmEdge = useMutation(api.network.confirmEdge);
  const loadSynthetic = useMutation(api.network.loadSynthetic);
  const confirm = useMutation(api.leadership.confirmClaim);
  const review = useMutation(api.leadership.setReviewState);
  const resolve = useMutation(api.leadership.resolveIdentityConflict);
  const suppress = useMutation(api.leadership.suppressProfessional);
  const deleteProfessional = useMutation(api.lifecycle.deleteProfessional);
  if (
    peopleRaw === undefined ||
    runsRaw === undefined ||
    budget === undefined ||
    pathsRaw === undefined ||
    netRaw === undefined ||
    connectionsRaw === undefined
  ) {
    return (
      <p className="muted" role="status">
        Loading people…
      </p>
    );
  }
  const wsId = ws.workspaceId;
  const guard = async (fn: () => Promise<unknown>): Promise<string | null> => {
    try {
      await fn();
      return null;
    } catch (e) {
      return errorMessage(e);
    }
  };
  // Network refusals are shown in plain words; the structured code and reason stay in the backend error.
  const netGuard = async (fn: () => Promise<unknown>): Promise<string | null> => {
    const message = await guard(fn);
    return message === null ? null : friendlyNetworkError(message);
  };
  const actions: PeopleActions = {
    canReview: ws.isAdmin || ws.roles.includes("reviewer"),
    isAdmin: ws.isAdmin,
    confirmClaim: (claimId, input) =>
      guard(() =>
        confirm({ workspaceId: wsId, claimId: claimId as Id<"evidenceClaims">, ...input }),
      ),
    setReview: (affiliationId, state) =>
      guard(() =>
        review({ workspaceId: wsId, affiliationId: affiliationId as Id<"affiliations">, state }),
      ),
    resolveConflict: (professionalId) =>
      guard(() =>
        resolve({ workspaceId: wsId, professionalId: professionalId as Id<"professionals"> }),
      ),
    suppress: (professionalId) =>
      guard(() =>
        suppress({ workspaceId: wsId, professionalId: professionalId as Id<"professionals"> }),
      ),
    deletePerson: (professionalId, reason) =>
      guard(() =>
        deleteProfessional({
          workspaceId: wsId,
          professionalId: professionalId as Id<"professionals">,
          reason,
        }),
      ),
  };
  const people: PersonView[] = peopleRaw.map((p) => ({
    ...p,
    professionalId: String(p.professionalId),
    affiliationId: String(p.affiliationId),
    claims: p.claims.map((c) => ({ ...c, claimId: String(c.claimId) })),
  }));
  const runs: RunView[] = runsRaw.map((r) => ({ ...r, runId: String(r.runId) }));
  const synthetic = externalId.startsWith("SYN-");
  const data: PeopleViewData = {
    syntheticOrganization: synthetic,
    people,
    runs,
    budget: budget satisfies BudgetView,
    now: Date.now(),
  };
  const perms = networkPermissions(ws.roles);
  const introActions: IntroActions = {
    perms,
    addMember: (name, profileUrl) =>
      netGuard(() =>
        addMember({ workspaceId: wsId, displayName: name, ...(profileUrl ? { profileUrl } : {}) }),
      ),
    addIntermediary: async (name, profileUrl, descriptor): Promise<AddPersonResult> => {
      try {
        const r = await addIntermediary({
          workspaceId: wsId,
          displayName: name,
          ...(profileUrl ? { profileUrl } : {}),
          ...(descriptor ? { descriptor } : {}),
        });
        return r.ok
          ? { kind: "added", existing: r.existing }
          : { kind: "similar", candidates: r.candidates };
      } catch (e) {
        return { kind: "error", message: friendlyNetworkError(errorMessage(e)) };
      }
    },
    addConnection: (input) =>
      netGuard(() =>
        addEdge({
          workspaceId: wsId,
          ...input,
          aId: input.aId as Id<"professionals">,
          bId: input.bId as Id<"professionals">,
        }),
      ),
    replace: (edgeId, strength, note) =>
      netGuard(() =>
        replaceEdge({
          workspaceId: wsId,
          edgeId: edgeId as Id<"networkEdges">,
          strength,
          ...(note ? { note } : {}),
        }),
      ),
    end: (edgeId) =>
      netGuard(() => endEdge({ workspaceId: wsId, edgeId: edgeId as Id<"networkEdges"> })),
    confirm: (edgeId) =>
      netGuard(() => confirmEdge({ workspaceId: wsId, edgeId: edgeId as Id<"networkEdges"> })),
    deletePerson: (professionalId, reason) =>
      netGuard(() =>
        deleteProfessional({
          workspaceId: wsId,
          professionalId: professionalId as Id<"professionals">,
          reason,
        }),
      ),
    ...(synthetic
      ? {
          loadSynthetic: () => netGuard(() => loadSynthetic({ workspaceId: wsId, organizationId })),
        }
      : {}),
  };
  const intros: IntrosViewData = {
    synthetic: pathsRaw.synthetic,
    valley: pathsRaw.valley,
    memberCount: pathsRaw.memberCount,
    eligibleTargetCount: pathsRaw.eligibleTargetCount,
    counts: pathsRaw.counts,
    paths: pathsRaw.paths,
    truncated: pathsRaw.truncated,
    truncatedReasons: pathsRaw.truncatedReasons,
    network: netRaw,
    connections: {
      items: connectionsRaw.connections,
      total: connectionsRaw.total,
      truncated: connectionsRaw.truncated,
      truncatedReasons: connectionsRaw.truncatedReasons,
    },
    now: data.now,
  };
  const canSearch = ws.isAdmin || ws.roles.includes("analyst");
  return (
    <PeopleTab
      data={data}
      actions={actions}
      intros={intros}
      introActions={introActions}
      controls={
        <DiscoveryControls
          organizationId={organizationId}
          synthetic={synthetic}
          budget={budget}
          active={runs.some((r) => r.status === "queued" || r.status === "running")}
          hasResult={runs.some((r) => r.status === "completed")}
          unretrieved={discoveryState(runs, data.now).kind === "partial"}
          canSearch={canSearch}
        />
      }
    />
  );
}

function DiscoveryControls({
  organizationId,
  synthetic,
  budget,
  active,
  hasResult,
  unretrieved,
  canSearch,
}: {
  organizationId: Id<"organizations">;
  synthetic: boolean;
  budget: BudgetView;
  active: boolean;
  hasResult: boolean;
  /** The latest search started but its result was never retrieved. */
  unretrieved: boolean;
  canSearch: boolean;
}) {
  const ws = useWorkspace();
  const start = useMutation(api.leadership.startDiscovery);
  const [confirming, setConfirming] = useState<"find" | "refresh" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ title: string; body: string } | null>(null);
  // One key per confirmation: a double click or retry replays the same batch instead of paying twice.
  const key = useRef(newKey());
  const left = creditsLeft(budget);
  const cost = estimateTenths(1, synthetic);
  const unavailable = !synthetic && !budget.liveEnabled;
  const blocked = unavailable || (!synthetic && left !== null && left < cost);
  const run = async (refresh: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await start({
        workspaceId: ws.workspaceId,
        organizationIds: [organizationId],
        requestKey: key.current,
        ...(refresh ? { refresh: true } : {}),
      });
      key.current = newKey();
      if (!r.ok) {
        setMessage({
          title: "Another search is already running",
          body: "Wait for it to finish before starting a new one.",
        });
      } else {
        const first = r.runs[0];
        if (first?.status === "skipped_fresh") {
          setMessage({
            title: "Recent result reused",
            body: `This account was searched less than ${FRESH_DAYS} days ago. Use Refresh to search again.`,
          });
        }
      }
    } catch (e) {
      setMessage({ title: "The search was not started", body: errorMessage(e) });
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  };
  if (!canSearch) {
    return (
      <p className="muted">Your role can review results but cannot start a provider search.</p>
    );
  }
  if (active) {
    return (
      <button type="button" className="btn" disabled>
        <Spinner /> Search in progress
      </button>
    );
  }
  return (
    <>
      {confirming ? (
        <div className="actions">
          <span>
            <PaidSearchNotice synthetic={synthetic} unretrieved={unretrieved} costTenths={cost} />
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => run(confirming === "refresh")}
          >
            {busy ? (
              <>
                <Spinner /> Starting…
              </>
            ) : (
              "Confirm and search"
            )}
          </button>
          <button type="button" className="btn" onClick={() => setConfirming(null)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="actions">
          {hasResult || unretrieved ? (
            <button
              type="button"
              className="btn"
              disabled={blocked || busy}
              onClick={() => setConfirming("refresh")}
            >
              {unretrieved ? "Search again (new paid request)" : "Refresh"}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={blocked || busy}
              onClick={() => setConfirming("find")}
            >
              Find decision-makers
            </button>
          )}
          {blocked ? (
            <span className="muted">
              {unavailable
                ? "Live discovery is not enabled."
                : `Not enough credits left (${credits(left ?? 0)}).`}
            </span>
          ) : null}
        </div>
      )}
      {message ? (
        <Notice tone="warning" title={message.title}>
          {message.body}
        </Notice>
      ) : null}
    </>
  );
}
