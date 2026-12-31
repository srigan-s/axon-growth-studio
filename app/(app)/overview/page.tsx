"use client";

import { useMutation, useQuery } from "convex/react";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Database,
  FlaskConical,
  PenLine,
  Star,
} from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { human } from "../../../domain/stages";
import { MetricNote } from "../../_components/explain";
import { AskedFor, askedTwice } from "../../_components/FieldNotes";
import { HexMap } from "../../_components/HexMap";
import { LatestJobs } from "../../_components/Jobs";
import { Journey, PageHeader, Section } from "../../_components/kit";
import { planDecisions, WhereTheyAre } from "../../_components/Plan";
import { Fit, Loading, label, OrgLink, orgHref, useTask } from "../../_components/studio";
import { EmptyState } from "../../_components/ui";
import { WarmLeads } from "../../_components/Warmth";
import { useWorkspace } from "../../_components/Workspace";
import { formatDate } from "../../_lib/format";

export default function OverviewPage() {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.dashboard.overview, { workspaceId });
  const load = useMutation(api.ingest.loadSnapshot);
  const { busy, run, feedback } = useTask();
  const orgs = useQuery(api.organizations.list, { workspaceId });
  const asks = useQuery(api.asks.list, { workspaceId });
  const customers = useQuery(api.plans.list, { workspaceId });
  const [now] = useState(() => Date.now());
  if (!d) return <Loading what="overview" />;
  const twice = asks ? askedTwice(asks) : 0;
  const decisions = [
    ...d.waiting.map((o) => ({
      key: `asked-${o.id}`,
      hue: "outreach",
      count: o.questions as number | null,
      text: `question${o.questions === 1 ? "" : "s"} from ${o.name} to answer`,
      href: orgHref(o.id, "outreach#page"),
    })),
    ...planDecisions(customers ?? [], now).map((x) => ({ ...x, hue: "value", count: null })),
    {
      key: "drafts",
      hue: "outreach",
      count: d.pendingReview as number | null,
      text: "outreach drafts to review",
      href: "/outreach?status=pending_review",
    },
    {
      key: "duplicates",
      hue: "match",
      count: d.duplicates as number | null,
      text: "possible duplicates to check",
      href: "/settings?tab=data",
    },
    {
      key: "asks",
      hue: "value",
      count: twice,
      text: `request${twice === 1 ? "" : "s"} from more than one organization`,
      href: "#asks",
    },
    ...d.due.map((o) => ({
      key: o.id as string,
      hue: "value",
      count: null,
      text: `${o.name}: ${o.nextAction ?? "follow up"} (${formatDate(o.followUpDate ?? "")})`,
      href: orgHref(o.id),
    })),
  ].filter((x) => x.count !== 0);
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
          <Journey
            label="From directory to approved message"
            steps={[
              {
                value: d.organizations,
                label: "Organizations",
                href: "/organizations",
                icon: <Building2 size={20} />,
              },
              {
                value: d.shortlisted,
                label: "Shortlisted",
                href: "/organizations?view=shortlist",
                icon: <Star size={20} />,
              },
              {
                value: d.researched,
                label: "Researched",
                hint: d.running ? `${d.running} running` : undefined,
                href: "/research",
                icon: <FlaskConical size={20} />,
              },
              {
                value: d.pendingReview,
                label: "Drafts to review",
                href: "/outreach?status=pending_review",
                icon: <PenLine size={20} />,
              },
              {
                value: d.approved,
                label: "Approved",
                hint: d.exported ? `${d.exported} exported` : undefined,
                href: `/outreach?status=${d.approved > d.exported ? "approved" : d.exported ? "exported" : "approved"}`,
                icon: <CheckCircle2 size={20} />,
              },
            ]}
          />
          <Section title="Needs a decision" id="decide" tone="panel">
            {decisions.length ? (
              <ul className="todo">
                {decisions.map((x) => (
                  <li key={x.key} data-hue={x.hue}>
                    <Link href={x.href}>
                      <span className="todo-mark num" aria-hidden={x.count === null}>
                        {x.count ?? <CalendarClock size={18} />}
                      </span>
                      <span>{x.text}</span>
                      <ArrowRight size={16} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nothing is waiting for you.</p>
            )}
          </Section>
          {customers?.length ? <WhereTheyAre customers={customers} now={now} /> : null}
          <Section
            title="Everyone we know about"
            id="map"
            action={<Link href="/organizations">See the table</Link>}
          >
            {orgs ? <HexMap orgs={orgs} /> : <Loading what="map" />}
          </Section>
          <Section
            title="Strongest prospects"
            id="top"
            action={<Link href="/organizations">All organizations</Link>}
          >
            <p className="muted ranked-key">
              Ranked by fit and evidence together, so a lower fit with more evidence can come first.
            </p>
            <ol className="ranked">
              {d.top.map((o, i) => (
                <li key={o.id} style={{ "--i": i } as CSSProperties}>
                  <span className="rank num">{i + 1}</span>
                  <span className="ranked-name">
                    <OrgLink id={o.id} name={o.name} />
                    <span className="sub">
                      {label(o.orgType)} · {human(o.stage)}
                    </span>
                  </span>
                  <Fit fit={o.observedFit} coverage={o.coverage} />
                </li>
              ))}
            </ol>
            <MetricNote of={["fit", "coverage"]} />
          </Section>
          {asks ? <AskedFor asks={asks} /> : <Loading what="field notes" />}
          {orgs ? <LatestJobs orgs={orgs} /> : null}
          <WarmLeads />
        </>
      )}
    </>
  );
}
