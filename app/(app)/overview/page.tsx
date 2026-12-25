"use client";

import { useMutation, useQuery } from "convex/react";
import { ArrowRight, Database } from "lucide-react";
import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import { human } from "../../../domain/stages";
import { MetricNote } from "../../_components/explain";
import { KpiStrip, PageHeader, Section } from "../../_components/kit";
import { Fit, Loading, label, OrgLink, orgHref, useTask } from "../../_components/studio";
import { EmptyState } from "../../_components/ui";
import { WarmLeads } from "../../_components/Warmth";
import { useWorkspace } from "../../_components/Workspace";
import { formatDate, formatInt } from "../../_lib/format";

export default function OverviewPage() {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.dashboard.overview, { workspaceId });
  const load = useMutation(api.ingest.loadSnapshot);
  const { busy, run, feedback } = useTask();
  if (!d) return <Loading what="overview" />;
  return (
    <>
      <PageHeader
        title="Overview"
        sub="Find research teams that fit Axon, check the evidence, and decide who to contact."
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
                href: "/organizations",
              },
              {
                value: d.shortlisted,
                label: "Shortlisted",
                href: "/organizations?view=shortlist",
              },
              {
                value: d.researched,
                label: "Researched",
                hint: d.running ? `${d.running} running` : undefined,
                href: "/research",
              },
              {
                value: d.pendingReview,
                label: "Drafts to review",
                href: "/outreach?status=pending_review",
              },
            ]}
          />
          <div className="grid-main">
            <div>
              <Section
                title="Strongest prospects"
                id="top"
                action={<Link href="/organizations">All organizations</Link>}
              >
                <MetricNote of={["fit", "coverage"]} />
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Organization</th>
                        <th>Fit</th>
                        <th>Stage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.top.map((o) => (
                        <tr key={o.id}>
                          <td>
                            <OrgLink id={o.id} name={o.name} />
                            <span className="sub">{label(o.orgType)}</span>
                          </td>
                          <td>
                            <Fit fit={o.observedFit} coverage={o.coverage} />
                          </td>
                          <td>{human(o.stage)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>
              <WarmLeads />
            </div>
            <div>
              <Section title="Needs a decision" id="decide" tone="panel">
                <ul className="plain-list">
                  {d.pendingReview ? (
                    <li>
                      <Link href="/outreach?status=pending_review">
                        <strong className="num">{d.pendingReview}</strong> outreach drafts to review
                      </Link>
                    </li>
                  ) : null}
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
                        {o.name}: {o.nextAction ?? "follow up"} ({formatDate(o.followUpDate ?? "")})
                      </Link>
                    </li>
                  ))}
                  {d.pendingReview || d.duplicates || d.due.length ? null : (
                    <li className="muted">Nothing is waiting for you.</li>
                  )}
                </ul>
              </Section>
            </div>
          </div>
        </>
      )}
    </>
  );
}
