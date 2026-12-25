"use client";

import { useMutation, useQuery } from "convex/react";
import { Lock } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { usd } from "../../domain/research/budget";
import { useConfirmedPulse } from "../_lib/usePulse";
import type { DetailView, OutreachData, ResearchRunView } from "../_lib/view";
import { AccountNotesLive } from "./AccountNotesLive";
import { ActivityPanel, QualificationReevaluation } from "./ActivityPanel";
import { OpportunitiesPanel } from "./OpportunitiesPanel";
import { OrgDetailView } from "./OrgDetailView";
import { NextStageButton, ShortlistButton } from "./OrgHeaderActions";
import { OutreachPanel, outreachEvidence } from "./OutreachPanel";
import { PeopleLive } from "./PeopleLive";
import { ResearchPanel } from "./ResearchPanel";
import researchStyles from "./ResearchPanel.module.css";
import { RestrictionList } from "./RestrictionList";
import { computeStages, type TabKey } from "./StageNav";
import { IndeterminateBar, Notice, Spinner } from "./ui";

// Each refusal names its own cause: dollars, the run allowance, or a concurrency/freshness safeguard.
const REFUSAL_TITLES: Record<string, string> = {
  budget_exhausted: "Monetary budget exhausted",
  run_allowance_exhausted: "Research run allowance reached",
  run_in_progress: "Another research run is in progress",
  recently_researched: "Researched recently",
  not_active: "Not active on the roster",
};

import { errorMessage, useWorkspace } from "./Workspace";

type Props = { detail: DetailView; organizationId: Id<"organizations">; tab: TabKey };

export function LiveOrgView({ detail, organizationId, tab }: Props) {
  const ws = useWorkspace();
  const runsRaw = useQuery(api.research.listForOrganization, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const outreachRaw = useQuery(api.outreach.getForOrganization, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const runs: ResearchRunView[] = (runsRaw ?? []).map((r) => ({
    id: String(r.id),
    status: r.status,
    mode: r.mode,
    model: r.model,
    completedAt: r.completedAt,
    costMicros: r.costMicros,
    error: r.error,
    usage: (r.usage as ResearchRunView["usage"]) ?? null,
    result: r.result,
    assessments: r.assessments,
  }));
  const outreach: OutreachData | null = outreachRaw
    ? {
        hasResearch: outreachRaw.hasResearch,
        canGenerate: outreachRaw.canGenerate,
        draft: outreachRaw.draft
          ? { ...outreachRaw.draft, id: String(outreachRaw.draft.id) }
          : null,
        approval: outreachRaw.approval,
        history: outreachRaw.history,
        briefMarkdown: outreachRaw.briefMarkdown,
        mode: "live",
      }
    : null;
  const activityRaw = useQuery(api.workspaceViews.activity, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const latest = runs.find((r) => r.status === "completed") ?? runs[0] ?? null;
  const stages = computeStages({
    coverage: detail.qualification.coverage,
    run: latest,
    hasDraft: outreach?.draft != null,
    approval: outreach?.approval.state ?? "none",
    hasResearch: outreach?.hasResearch ?? false,
  });
  const base = `/prospects/${organizationId}`;
  const loading = (what: string) => (
    <p className="muted" role="status">
      Loading {what}…
    </p>
  );
  return (
    <OrgDetailView
      detail={detail}
      overviewRun={latest}
      backHref="/prospects"
      tab={tab}
      tabHref={(t) => (t === "overview" ? base : `${base}?tab=${t}`)}
      stages={stages}
      shortlist={<ShortlistToggle organizationId={organizationId} />}
      notes={<AccountNotesLive organizationId={organizationId} />}
      nextInResearch
      people={
        <PeopleLive organizationId={organizationId} externalId={detail.organization.externalId} />
      }
      opportunities={
        <OpportunitiesPanel
          qualification={detail.qualification}
          participantCount={detail.participants.count}
          run={latest}
          researchHref={`${base}?tab=research`}
        />
      }
      activity={
        activityRaw === undefined ? (
          loading("activity")
        ) : (
          <ActivityPanel
            data={activityRaw}
            orgHref={() => base}
            showOrg={false}
            approval={outreach?.approval}
            reevaluation={
              <QualificationReevaluation
                run={latest}
                policyVersion={detail.qualification.policyVersion}
                coverage={detail.qualification.coverage}
              />
            }
          />
        )
      }
      research={
        runsRaw === undefined ? (
          loading("research")
        ) : (
          <ResearchPanel
            runs={runs}
            qualification={detail.qualification}
            opportunitiesHref={`${base}?tab=opportunities`}
            controls={
              <ResearchControls
                organizationId={organizationId}
                running={runs.some((r) => r.status === "running")}
                next={<NextStageButton href={`${base}?tab=opportunities`} label="Opportunities" />}
              />
            }
          />
        )
      }
      outreach={
        outreach === null ? (
          loading("outreach")
        ) : (
          <OutreachPanel
            data={outreach}
            externalId={detail.organization.externalId}
            evidence={outreachEvidence(latest)}
            researchHref={`${base}?tab=research`}
            draftSection={(readOnly) => (
              <DraftControls organizationId={organizationId} data={outreach} readOnly={readOnly} />
            )}
            approvalControls={<ApprovalControls organizationId={organizationId} data={outreach} />}
          />
        )
      }
    />
  );
}

function ShortlistToggle({ organizationId }: { organizationId: Id<"organizations"> }) {
  const ws = useWorkspace();
  const on = useQuery(api.workspaceViews.isShortlisted, {
    workspaceId: ws.workspaceId,
    organizationId,
  });
  const toggle = useMutation(api.workspaceViews.toggleShortlist);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pulse, confirmed] = useConfirmedPulse();
  return (
    <>
      <ShortlistButton
        pulse={pulse}
        on={on === true}
        busy={busy || on === undefined}
        onToggle={async () => {
          setBusy(true);
          setMessage(null);
          try {
            await toggle({ workspaceId: ws.workspaceId, organizationId });
            confirmed();
          } catch (e) {
            setMessage(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      {message ? (
        <span className="org-actions-note muted" role="status">
          {message}
        </span>
      ) : null}
    </>
  );
}

function ResearchControls({
  organizationId,
  running,
  next,
}: {
  organizationId: Id<"organizations">;
  running: boolean;
  /** The Next button, shown on the same line as Run research. */
  next: ReactNode;
}) {
  const ws = useWorkspace();
  const budget = useQuery(api.research.budgetStatus, { workspaceId: ws.workspaceId });
  const start = useMutation(api.research.startResearch);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [refusal, setRefusal] = useState("Not started");
  const run = async () => {
    setBusy(true);
    setMessage(null);
    setRefusal("Not started");
    try {
      // Explicit, confirmed re-run from the organization page: the 30-day guard is for other entry points.
      const r = await start({ workspaceId: ws.workspaceId, organizationId, refresh: true });
      if (!r.ok) {
        setRefusal(REFUSAL_TITLES[r.code] ?? "Not started");
        setMessage(r.reason);
      }
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  return (
    <div className={researchStyles.runControls}>
      {running ? (
        <Notice tone="neutral" title="Research is running">
          Searching public sources (bounded to 5 searches and 5 fetches). Results appear here when
          the run finishes.
          <IndeterminateBar />
        </Notice>
      ) : confirming ? (
        <div className="actions">
          <span>
            This makes a <strong>paid</strong> API call. It reserves up to{" "}
            {budget ? usd(budget.reservePerRunMicros) : "…"}; unused funds are released once the
            final cost is known. If the charge cannot be confirmed, the full reserve is counted as
            spent.
          </span>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>
            {busy ? (
              <>
                <Spinner />
                Starting…
              </>
            ) : (
              "Confirm and run"
            )}
          </button>
          <button type="button" className="btn" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="actions">
          <button
            type="button"
            className="btn"
            disabled={!budget?.canStart || busy}
            aria-describedby={budget && !budget.canStart ? "research-budget-blocked" : undefined}
            onClick={() => setConfirming(true)}
          >
            Run research
          </button>
          <span className="actions-next">{next}</span>
        </div>
      )}
      {budget && !budget.canStart && !confirming ? (
        <div id="research-budget-blocked" className="muted">
          <p>
            Research is blocked. Budget {usd(budget.remainingMicros)} of {usd(budget.limitMicros)}{" "}
            left · research runs {budget.realRunsStarted} of {budget.realRunsLimit}
          </p>
          <RestrictionList restrictions={budget.restrictions} />
        </div>
      ) : null}
      {message ? (
        <Notice tone="warning" title={refusal}>
          {message}
        </Notice>
      ) : null}
    </div>
  );
}

function DraftControls({
  organizationId,
  data,
  readOnly,
}: {
  organizationId: Id<"organizations">;
  data: OutreachData;
  readOnly: ReactNode;
}) {
  const ws = useWorkspace();
  const request = useMutation(api.outreach.requestDraft);
  const save = useMutation(api.outreach.saveEdit);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [questions, setQuestions] = useState("");
  const generate = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await request({ workspaceId: ws.workspaceId, organizationId });
      setMessage(r.ok ? "Draft requested. It appears here if it passes validation." : r.reason);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const beginEdit = () => {
    if (!data.draft) return;
    setSubject(data.draft.content.subject);
    setBody(data.draft.content.body);
    setQuestions(data.draft.content.discoveryQuestions.join("\n"));
    setEditing(true);
  };
  const submit = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await save({
        workspaceId: ws.workspaceId,
        organizationId,
        content: {
          subject,
          body,
          discoveryQuestions: questions
            .split("\n")
            .map((q) => q.trim())
            .filter(Boolean),
        },
      });
      if (r.ok) setEditing(false);
      else setMessage(`Edit rejected by validation: ${r.reason.replaceAll("_", " ")}.`);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (!data.hasResearch) return <>{readOnly}</>;
  // Server rule (outreach.getForOrganization): no eligible evidence means no generation.
  const noEvidence = data.canGenerate === false;
  return (
    <div className="actions-block">
      {editing ? null : readOnly}
      {editing ? (
        <>
          <div className="field">
            <label htmlFor="o-subject">Subject</label>
            <input
              id="o-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={120}
            />
          </div>
          <div className="field">
            <label htmlFor="o-body">Body</label>
            <textarea id="o-body" rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="o-q">Discovery questions (one per line)</label>
            <textarea
              id="o-q"
              rows={5}
              value={questions}
              onChange={(e) => setQuestions(e.target.value)}
            />
          </div>
          <div className="actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>
              Save as new version
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className="actions">
          {data.draft ? (
            <button type="button" className="btn" onClick={beginEdit}>
              Edit draft
            </button>
          ) : null}
          <button
            type="button"
            className={`btn${data.draft ? "" : " btn-primary"}`}
            disabled={busy || noEvidence}
            aria-describedby={noEvidence ? "draft-needs-evidence" : undefined}
            onClick={generate}
          >
            {busy ? (
              <>
                <Spinner />
                Generating draft…
              </>
            ) : data.draft ? (
              "Regenerate with the model (paid, about $0.01)"
            ) : (
              "Generate draft (paid, about $0.01)"
            )}
          </button>
        </div>
      )}
      {noEvidence && !editing ? (
        <p id="draft-needs-evidence" className="muted" role="status">
          Verified supporting evidence is required before generating outreach.
        </p>
      ) : null}
      {message ? (
        <Notice tone="warning" title="Note">
          {message}
        </Notice>
      ) : null}
    </div>
  );
}

function ApprovalControls({
  organizationId,
  data,
}: {
  organizationId: Id<"organizations">;
  data: OutreachData;
}) {
  const ws = useWorkspace();
  const approve = useMutation(api.outreach.approve);
  const revoke = useMutation(api.outreach.revoke);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data.draft) return null;
  const draftId = data.draft.id as Id<"outreachDrafts">;
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const blocked = data.draft.basis !== undefined && data.draft.basis !== "current";
  return (
    <div className="actions-block">
      <div className="actions">
        {data.approval.state !== "approved" ? (
          <button
            type="button"
            className={`btn btn-primary${blocked ? " btn-blocked" : ""}`}
            disabled={busy || blocked}
            title={blocked ? "Save a reviewed version first" : undefined}
            onClick={() =>
              act(() =>
                approve({ workspaceId: ws.workspaceId, organizationId, expectedDraftId: draftId }),
              )
            }
          >
            {blocked ? <Lock size={14} aria-hidden /> : null}
            Approve draft
          </button>
        ) : null}
        {data.approval.state !== "none" ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => act(() => revoke({ workspaceId: ws.workspaceId, organizationId }))}
          >
            Revoke approval
          </button>
        ) : null}
      </div>
      {blocked && data.approval.state !== "approved" ? (
        <p className="blocked-note">Save a reviewed version of this draft before approving.</p>
      ) : null}
      {message ? (
        <Notice tone="warning" title="Not changed">
          {message}
        </Notice>
      ) : null}
    </div>
  );
}
