"use client";

import { useMutation, useQuery } from "convex/react";
import { ArrowRight, CalendarClock, Database, ListChecks, Trophy } from "lucide-react";
import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import { human, STAGES } from "../../../domain/stages";
import { KpiStrip, Meter, PageHeader, Section } from "../../_components/kit";
import { Fit, Loading, label, OrgLink, orgHref, useTask } from "../../_components/studio";
import { EmptyState } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatDate, formatInt, formatUsd } from "../../_lib/format";

export default function OverviewPage() {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.dashboard.overview, { workspaceId });
  const load = useMutation(api.ingest.loadSnapshot);
  const { busy, run, feedback } = useTask();
  if (!d) return <Loading what="overview" />;
  const max = Math.max(1, ...d.types.map((t) => t.count));
  const stageCount = new Map(d.stages.map((s) => [s.key, s.count]));
  return (
    <>
      <PageHeader
        title="Overview"
        sub="Which preclinical research teams look like a fit for Axon, what the public evidence says, and what needs a decision next."
        actions={
          <Link className="btn btn-primary" href="/discovery">
            Find organizations <ArrowRight size={15} aria-hidden />
          </Link>
        }
      />
      {feedback}
      {d.organizations === 0 ? (
        <EmptyState
          title="Your directory is empty"
          icon={<Database size={22} aria-hidden />}
          action={
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => run("load", () => load({ workspaceId }), "Loading started")}
            >
              {busy ? "Starting…" : "Load public snapshot"}
            </button>
          }
        >
          Load real organizations with their publications, trials and grants, collected from public
          sources. It takes a few seconds and costs nothing.
        </EmptyState>
      ) : (
        <>
          <KpiStrip
            label="Workspace totals"
            items={[
              {
                value: formatInt(d.organizations),
                label: "Organizations",
                hint: `${formatInt(d.sources)} public sources`,
              },
              { value: d.shortlisted, label: "Shortlisted" },
              {
                value: d.researched,
                label: "Researched",
                hint: d.running ? `${d.running} running` : `${d.failed} failed`,
              },
              {
                value: d.opportunities,
                label: "Axon opportunities",
                hint: "Hypotheses to validate",
              },
              { value: d.proposals, label: "Pilot proposals" },
              { value: formatUsd(d.costMicros), label: "AI spend" },
            ]}
          />
          <div className="grid-main">
            <div>
              <Section
                title="Strongest prospects"
                icon={<Trophy size={18} aria-hidden />}
                id="top"
                action={<Link href="/organizations">All organizations</Link>}
              >
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Organization</th>
                        <th>Type</th>
                        <th>Observed fit</th>
                        <th>Stage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.top.map((o) => (
                        <tr key={o.id}>
                          <td>
                            <OrgLink id={o.id} name={o.name} />
                          </td>
                          <td>{label(o.orgType)}</td>
                          <td>
                            <Fit fit={o.observedFit} coverage={o.coverage} />
                          </td>
                          <td>{human(o.stage)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted small">
                  Ranked by fit adjusted for evidence coverage. Competitors, existing associations
                  and out-of-scope organizations are left out.
                </p>
              </Section>
            </div>
            <div>
              <Section
                title="Needs a decision"
                icon={<ListChecks size={18} aria-hidden />}
                id="decide"
                tone="panel"
              >
                <ul className="plain-list">
                  <li>
                    <Link href="/outreach?status=pending_review">
                      <strong className="num">{d.pendingReview}</strong> outreach drafts to review
                    </Link>
                  </li>
                  {d.duplicates ? (
                    <li>
                      <Link href="/settings?tab=data">
                        <strong className="num">{d.duplicates}</strong> possible duplicates to check
                      </Link>
                    </li>
                  ) : null}
                  {d.due.map((o) => (
                    <li key={o.id}>
                      <Link href={orgHref(o.id)}>
                        <CalendarClock size={14} aria-hidden /> {o.name}:{" "}
                        {o.nextAction ?? "follow up"} ({formatDate(o.followUpDate ?? "")})
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section
                title="Pipeline"
                id="pipe"
                tone="panel"
                action={<Link href="/pipeline">Open</Link>}
              >
                <dl className="counts">
                  {STAGES.filter((s) => stageCount.get(s)).map((s) => (
                    <div key={s}>
                      <dt>{human(s)}</dt>
                      <dd className="num">{stageCount.get(s)}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
              <Section title="Who is in the directory" id="types" tone="panel">
                <ul className="bars">
                  {d.types.map((t) => (
                    <li key={t.key}>
                      <Link href={`/organizations?type=${t.key}`}>{label(t.key)}</Link>
                      <Meter value={t.count} max={max} label={label(t.key)} tone="neutral" />
                      <span className="num">{t.count}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          </div>
        </>
      )}
    </>
  );
}
