import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityPanel, QualificationReevaluation } from "../../../_components/ActivityPanel";
import { OpportunitiesPanel } from "../../../_components/OpportunitiesPanel";
import { OrgDetailView } from "../../../_components/OrgDetailView";
import { PreviewShortlist } from "../../../_components/OrgHeaderActions";
import { OutreachPanel, outreachEvidence } from "../../../_components/OutreachPanel";
import { PeopleTab, PreviewDiscoveryControls } from "../../../_components/PeopleTab";
import { PreviewAccountNotes } from "../../../_components/PreviewAccountNotes";
import { ResearchPanel } from "../../../_components/ResearchPanel";
import { computeStages, parseTab } from "../../../_components/StageNav";
import { Notice } from "../../../_components/ui";
import { loadPreview } from "../../../_lib/devPreview";
import { syntheticIntros } from "../../../_lib/introsPreview";
import { syntheticPeople } from "../../../_lib/peoplePreview";
import type { OutreachData } from "../../../_lib/view";

/**
 * ?draft=approved|stale renders the outreach and activity tabs in a simulated approval state so the
 * layout of those states can be reviewed. Timestamps are derived from the recorded run; nothing is
 * stored and no action is wired. The default route shows the recorded draft unchanged.
 */
function simulate(
  outreach: OutreachData,
  variant: string | undefined,
  at: number,
): { outreach: OutreachData; approvals: { id: string; approvedAt: number }[] } {
  if (!outreach.draft || (variant !== "approved" && variant !== "stale"))
    return { outreach, approvals: [] };
  const approvedAt = at + 3_600_000;
  const stale = variant === "stale";
  return {
    outreach: {
      ...outreach,
      draft: { ...outreach.draft, basis: stale ? "outdated" : "current" },
      approval: stale
        ? { state: "stale", approvalId: "sim-approval", approvedAt, reasons: ["evidence_changed"] }
        : { state: "approved", approvalId: "sim-approval", approvedAt, approvedBy: "reviewer" },
      history: [
        {
          version: outreach.draft.version,
          source: outreach.draft.source,
          createdAt: at,
          basis: stale ? "outdated" : "current",
        },
      ],
    },
    approvals: [{ id: "sim-approval", approvedAt }],
  };
}

function PreviewApprovalControls({ outreach }: { outreach: OutreachData }) {
  const basis = outreach.draft?.basis;
  const blocked = basis !== undefined && basis !== "current";
  return (
    <div className="actions-block">
      <div className="actions">
        {outreach.approval.state !== "approved" ? (
          <button
            type="button"
            className={`btn btn-primary${blocked ? " btn-blocked" : ""}`}
            disabled
          >
            {blocked ? <Lock size={14} aria-hidden /> : null}
            Approve draft
          </button>
        ) : null}
        {outreach.approval.state !== "none" ? (
          <button type="button" className="btn" disabled>
            Revoke approval
          </button>
        ) : null}
      </div>
      <p className="blocked-note">
        {blocked
          ? "Save a reviewed draft in the signed-in workspace before approving."
          : "Approval actions are available in the signed-in workspace."}
      </p>
    </div>
  );
}

export default async function PreviewOrganization({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    tab?: string;
    draft?: string;
  }>;
}) {
  const { id } = await params;
  const { tab: tabParam, draft: variant } = await searchParams;
  const tab = parseTab(tabParam);
  const preview = await loadPreview();
  const detail = preview.details.get(id);
  const extra = preview.extras.get(id);
  if (!detail || !extra) notFound();
  const base = `/dev-preview/prospects/${id}`;
  const run = extra.runs[0] ?? null;
  const sim = simulate(extra.outreach, variant, run?.completedAt ?? 0);
  const simulated = sim.outreach !== extra.outreach;
  const tabHref = (t: string) => (t === "overview" ? base : `${base}?tab=${t}`);
  return (
    <OrgDetailView
      detail={detail}
      overviewRun={run}
      backHref="/dev-preview/prospects"
      tab={tab}
      tabHref={tabHref}
      stages={computeStages({
        coverage: detail.qualification.coverage,
        run,
        hasDraft: extra.outreach.draft !== null,
        approval: "none",
        hasResearch: extra.outreach.hasResearch,
      })}
      shortlist={<PreviewShortlist />}
      notes={<PreviewAccountNotes />}
      research={
        <ResearchPanel
          runs={extra.runs}
          qualification={detail.qualification}
          opportunitiesHref={tabHref("opportunities")}
        />
      }
      people={
        <>
          <Notice compact title="No people recorded in the preview">
            This real organization has no decision-makers or connections in the fixture preview, and
            fictional people are never attached to a real ACO. See the{" "}
            <Link href="/dev-preview/demo">fictional demonstration</Link>.
          </Notice>
          <PeopleTab
            preview
            intros={syntheticIntros("realempty", run?.completedAt ?? 1_800_000_000_000)}
            data={syntheticPeople(
              detail.organization.name,
              "https://www.demo-aco.example/leadership",
              "off",
              run?.completedAt ?? 1_800_000_000_000,
            )}
            controls={<PreviewDiscoveryControls hasResult={false} unretrieved={false} />}
          />
        </>
      }
      opportunities={
        <OpportunitiesPanel
          qualification={detail.qualification}
          participantCount={detail.participants.count}
          run={run}
          researchHref={tabHref("research")}
        />
      }
      outreach={
        <OutreachPanel
          data={sim.outreach}
          externalId={detail.organization.externalId}
          evidence={outreachEvidence(run)}
          researchHref={tabHref("research")}
          approvalControls={
            sim.outreach.draft ? <PreviewApprovalControls outreach={sim.outreach} /> : undefined
          }
          draftSection={
            simulated
              ? (readOnly) => (
                  <div className="actions-block">
                    {readOnly}
                    <div className="actions">
                      <button type="button" className="btn" disabled>
                        Edit draft
                      </button>
                      <button type="button" className="btn" disabled>
                        Regenerate with the model (paid, about $0.01)
                      </button>
                    </div>
                  </div>
                )
              : undefined
          }
        />
      }
      activity={
        <ActivityPanel
          data={{
            runs: preview.activity.runs.filter((r) => r.externalId === id),
            drafts: preview.activity.drafts.filter((r) => r.externalId === id),
            approvals: sim.approvals.map((x) => ({
              ...x,
              organizationId: null,
              externalId: id,
              name: detail.organization.name,
              revokedAt: null,
            })),
          }}
          orgHref={() => base}
          showOrg={false}
          approval={sim.outreach.approval}
          reevaluation={
            <QualificationReevaluation
              run={run}
              policyVersion={detail.qualification.policyVersion}
              coverage={detail.qualification.coverage}
            />
          }
        />
      }
    />
  );
}
