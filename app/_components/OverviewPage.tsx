import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  FlaskConical,
  Handshake,
  Info,
  Layers,
  Star,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { restrictionsOf } from "../../domain/research/availability";
import { RESEARCH_RESERVE_MICROS } from "../../domain/research/budget";
import { creditSummary, nextSteps, type PeopleOverview } from "../_lib/dashboardView";
import { formatDate } from "../_lib/format";
import { opportunityEvidenceLabel } from "../_lib/labels";
import type { BudgetView } from "../_lib/peopleView";
import type { OrgRef, OverviewActivity, OverviewData } from "../_lib/view";
import { PageHeader, Section } from "./kit";
import { ResearchBudgetCard } from "./ResearchBudgetCard";
import { Badge, EmptyState } from "./ui";

type Href = (o: OrgRef) => string;
const activityIcons = { research: FlaskConical, draft: FileText, approval: CheckCircle2 };

/**
 * Real workspace metrics only. Workflow stages overlap (a researched account can also be shortlisted),
 * so they are shown as independent counts against the roster, never as a conversion funnel.
 */
export function OverviewPage({
  data,
  orgHref,
  prospectsHref,
  discoveryHref,
  recentActivity,
  activityHref,
  hrefs,
  people,
  credits,
}: {
  data: OverviewData;
  orgHref: Href;
  prospectsHref: string;
  discoveryHref: string;
  recentActivity: OverviewActivity[];
  activityHref: string;
  hrefs: { research: string; outreach: string; shortlist: string };
  /** People and introduction coverage from the backend; null where it is not available (the fixture preview). */
  people: PeopleOverview | null;
  /** Sixtyfour decision-maker discovery credits; null where there is no signed-in workspace. */
  credits: BudgetView | null;
}) {
  const unavailable = "—";
  const flow = [
    { label: "Prospects", value: data.activeOrganizations, icon: Users },
    { label: "Researched", value: data.researched, icon: FlaskConical },
    { label: "Shortlisted", value: data.shortlisted, icon: Star },
    {
      label: "Accounts with decision-makers",
      value: people ? people.accountsWithDecisionMakers : unavailable,
      icon: UserCheck,
    },
    {
      label: "Accounts with supported paths",
      value: people ? people.accountsWithSupportedPaths : unavailable,
      icon: Handshake,
    },
  ];
  const peopleCounts = [
    { label: "Verified leaders", value: people ? people.verifiedLeaders : unavailable },
    { label: "Relevant stakeholders", value: people ? people.relevantStakeholders : unavailable },
    {
      label: "Supported paths",
      value: people ? people.paths.direct + people.paths.oneIntermediary : unavailable,
    },
    { label: "Potential introductions", value: people ? people.paths.potential : unavailable },
  ];
  const steps = people ? nextSteps(people) : [];
  const stepHref: Record<string, string> = {
    research: "?tab=research",
    leadership: "?tab=people",
    network: "?tab=people#network",
    review: "?tab=people",
  };
  const credit = creditSummary(credits);
  const b = data.budget;
  const attention: { title: string; href: string; sub?: string }[] = steps.map((st) => ({
    title: st.title,
    sub: st.accounts,
    href: `${orgHref(st.first)}${stepHref[st.key] ?? ""}`,
  }));
  if (data.pending.length > 0) {
    attention.push({
      title: `Review ${data.pending.length} outreach draft${data.pending.length === 1 ? "" : "s"}`,
      href: hrefs.outreach,
    });
  }
  if (data.researched > 0 && data.shortlisted === 0) {
    attention.push({
      title: "Shortlist accounts worth pursuing",
      href: prospectsHref,
    });
  }
  // Dollars and the run allowance are separate causes and are reported separately.
  for (const r of b ? restrictionsOf(b, RESEARCH_RESERVE_MICROS) : []) {
    attention.push({ title: r.title, href: hrefs.research });
  }
  return (
    <div className="overview-page">
      <PageHeader
        title="Overview"
        eyebrow="Growth intelligence"
        actions={
          <Link href={discoveryHref} className="btn btn-primary">
            Discover accounts <ArrowRight size={15} aria-hidden />
          </Link>
        }
      />

      <section aria-label="Workspace metrics" id="flow" className="ov-kpis-wrap">
        <details className="ov-info ov-method">
          <summary title="How these counts work">
            <Info size={16} aria-hidden />
            <span className="sr-only">How these counts work</span>
          </summary>
          <p>
            Independent counts against the roster. Stages overlap, so this is progress, not
            conversion. Prospects are active organizations on the CMS 2026 roster. Decision-makers
            are verified leaders and relevant stakeholders only; candidates are not counted. A
            supported path is a direct or one-intermediary relationship. Nothing here is a forecast.
          </p>
        </details>
        <ul className="ov-kpis" aria-label="Workspace counts">
          {flow.map(({ label, value, icon: Icon }) => (
            <li key={label} className="ov-kpi">
              <span className="ov-kpi-main">
                <Icon size={32} strokeWidth={1.75} aria-hidden />
                <span className="ov-kpi-value num">
                  {typeof value === "number" ? value.toLocaleString("en-US") : value}
                </span>
              </span>
              <span className="ov-kpi-label">{label}</span>
            </li>
          ))}
        </ul>
        <ul className="ov-kpis ov-kpis-people" aria-label="People and introduction counts">
          {peopleCounts.map(({ label, value }) => (
            <li key={label} className="ov-kpi">
              <span className="ov-kpi-value num">
                {typeof value === "number" ? value.toLocaleString("en-US") : value}
              </span>
              <span className="ov-kpi-label">{label}</span>
            </li>
          ))}
        </ul>
        <p className="muted ov-kpi-note">
          {people
            ? `Accounts, people and paths are different units and are counted separately.${people.truncated ? " A search limit was reached, so these are at least the numbers shown." : ""}`
            : "People and path counts come from the signed-in workspace; the fixture preview has none for real organizations."}
        </p>
      </section>

      <div className="ov-main-grid">
        <div className="ov-stack">
          <Section
            title="Recently researched"
            icon={<FlaskConical size={18} aria-hidden />}
            action={
              <Link href={hrefs.research}>
                View all <ArrowRight size={14} aria-hidden />
              </Link>
            }
            id="recent"
            tone="panel"
          >
            {data.recent.length === 0 ? (
              <EmptyState
                icon={<FlaskConical size={22} />}
                title="No research yet"
                action={
                  <Link href={prospectsHref} className="btn">
                    Browse prospects
                  </Link>
                }
              >
                Research is explicit and bounded. Researched accounts appear here.
              </EmptyState>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl ov-recent-table">
                  <thead>
                    <tr>
                      <th scope="col">Organization</th>
                      <th scope="col" className="r" title="Evidence coverage">
                        Evidence
                      </th>
                      <th scope="col" className="r" title="Observed fit">
                        Fit
                      </th>
                      <th scope="col">Disposition</th>
                      <th scope="col" title="Research completed">
                        Date
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent.map((r) => (
                      <tr key={r.externalId} className="row-link">
                        <td className="org-col">
                          <Link className="org-link" href={`${orgHref(r)}?tab=research`}>
                            {r.name}
                          </Link>
                          <span className="sub">{r.externalId}</span>
                        </td>
                        <td className="r num">
                          <span className="cell-main">{r.coverage}%</span>
                          <span className="sub">
                            {r.eligible} of {r.facts} facts eligible
                          </span>
                        </td>
                        <td className="r num">{r.observedFit ?? "—"}</td>
                        <td>
                          <Badge tone="warning">{r.disposition}</Badge>
                        </td>
                        <td className="num nowrap">
                          {formatDate(new Date(r.completedAt).toISOString().slice(0, 10))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section
            title="Shortlist"
            icon={<Star size={18} aria-hidden />}
            action={
              <Link href={hrefs.shortlist}>
                Open <ArrowRight size={14} aria-hidden />
              </Link>
            }
            id="sl"
            tone="panel"
          >
            {data.shortlistPreview.length === 0 ? (
              <div className="ov-shortlist-empty">
                <p>No accounts shortlisted</p>
                <Link href={prospectsHref} className="btn btn-sm">
                  Explore prospects
                </Link>
              </div>
            ) : (
              <ul className="queue ov-shortlist-list">
                {data.shortlistPreview.map((s) => (
                  <li key={s.externalId} className="qrow">
                    <div className="qrow-main">
                      <Link className="qrow-title" href={orgHref(s)}>
                        {s.name}
                      </Link>
                      <span className="sub">{s.externalId}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="ov-stack">
          <section className="ov-attn" aria-labelledby="attn-h" id="attn">
            <h2 id="attn-h" className="ov-attn-title">
              <AlertTriangle size={18} aria-hidden />
              Needs attention
            </h2>
            {attention.length === 0 ? (
              <p className="muted">Nothing is waiting on you.</p>
            ) : (
              <ul className="ov-attn-list">
                {attention.map((a) => (
                  <li key={a.title}>
                    <Link href={a.href} className="ov-attn-item">
                      <span className="ov-attn-text">
                        <strong>{a.title}</strong>
                        {a.sub ? <span className="sub">{a.sub}</span> : null}
                      </span>
                      <ArrowRight size={16} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ResearchBudgetCard budget={b} title="Anthropic research usage" />
          <section className="card ov-budget" aria-labelledby="credits-h" id="credits">
            <h2 id="credits-h" className="ov-h">
              Sixtyfour discovery credits
            </h2>
            {credit ? (
              <>
                <p className="ov-budget-main">
                  <span className="big-num num">{credit.left}</span>{" "}
                  <span className="muted">of {credit.limit} credits remaining</span>
                </p>
                <p className="muted">
                  Spent {credit.spent} · reserved {credit.reserved}. Credits are separate from the
                  dollar usage above.
                </p>
              </>
            ) : (
              <p className="muted">
                {credits === null
                  ? "Credits are tracked per signed-in workspace."
                  : "Not enabled. No credit budget is configured, so nothing has been requested or charged."}
              </p>
            )}
          </section>

          <Section
            title="Recent activity"
            icon={<Activity size={18} aria-hidden />}
            action={
              <Link href={activityHref} aria-label="View all agent activity">
                View all <ArrowRight size={14} aria-hidden />
              </Link>
            }
            id="recent-activity"
            tone="panel"
          >
            {recentActivity.length === 0 ? (
              <p className="muted">No activity recorded yet.</p>
            ) : (
              <ul className="queue ov-activity">
                {recentActivity.map((event) => {
                  const Icon = activityIcons[event.kind];
                  const date = new Date(event.at).toISOString();
                  return (
                    <li key={event.id} className="qrow">
                      <Icon size={16} strokeWidth={1.75} aria-hidden />
                      <div className="qrow-main">
                        <span className="qrow-title">{event.title}</span>
                        {event.organization ? (
                          <span className="sub">{event.organization}</span>
                        ) : null}
                      </div>
                      <time className="sub num" dateTime={date}>
                        {formatDate(date.slice(0, 10))}
                      </time>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
      </div>

      {/* Full width, below both dashboard columns. */}
      <div className="ov-stack ov-opps-wide">
        <Section
          title="Top opportunities"
          icon={<Layers size={18} aria-hidden />}
          action={
            <details className="ov-info ov-opportunity-note">
              <summary title="How opportunities are identified">
                <Info size={16} aria-hidden />
                <span className="sr-only">How opportunities are identified</span>
              </summary>
              <p>
                Capability matches indicate potential workflow needs, not confirmed buying intent.
                Verified evidence is labelled separately from indicative and context-only matches.
              </p>
            </details>
          }
          id="opps"
          tone="panel"
        >
          {data.opportunities.length === 0 ? (
            <p className="muted">Capability matches appear after research.</p>
          ) : (
            <ul className="queue ov-opps-list">
              {data.opportunities.map((o) => (
                <li key={o.capability} className="qrow">
                  <div className="qrow-main">
                    <span className="qrow-title">{o.capability}</span>
                    <span className="sub">
                      {o.orgs} of {data.researched} researched account
                      {data.researched === 1 ? "" : "s"}
                      {` · ${opportunityEvidenceLabel(o)}`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
