import {
  ChevronDown,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  Gauge,
  Layers,
  MapPin,
  ScanSearch,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatTimestamp, renderCell, safeHttpUrl, shortHash } from "../_lib/format";
import { FIELD_GROUPS, metaFor, trackLabel } from "../_lib/labels";
import type { DetailView, ResearchRunView } from "../_lib/view";
import activityStyles from "./ActivityPanel.module.css";
import { PageHeader, Section } from "./kit";
import opportunityStyles from "./OpportunitiesPanel.module.css";
import { NextStageButton, OrgHeaderActions } from "./OrgHeaderActions";
import styles from "./OrgOverview.module.css";
import outreachStyles from "./OutreachPanel.module.css";
import peopleStyles from "./PeopleTab.module.css";
import {
  AccountContext,
  CitationsCard,
  DimensionBars,
  MethodologyPanel,
  ParticipantsPanel,
  QualificationSummary,
  RemainingEvidenceGaps,
  StrategicOpportunity,
} from "./QualificationPanel";
import researchStyles from "./ResearchPanel.module.css";
import { nextTab, type Stage, TAB_LABEL, TabBar, type TabKey } from "./StageNav";
import { Badge, Notice, RosterStatusBadge, SnapshotStatusBadge } from "./ui";

export function OrgDetailView({
  detail,
  backHref,
  tab = "overview",
  tabHref,
  stages,
  research,
  people,
  notes,
  opportunities,
  outreach,
  activity,
  shortlist,
  overviewRun,
  nextInResearch = false,
}: {
  detail: DetailView;
  backHref: string;
  tab?: TabKey;
  tabHref: (tab: TabKey) => string;
  stages: Stage[];
  research: ReactNode;
  people: ReactNode;
  /** Manual account notes, shown on the Overview. */
  notes: ReactNode;
  opportunities: ReactNode;
  outreach: ReactNode;
  activity: ReactNode;
  /** Shortlist control for the header actions row (live toggle, or the preview stand-in). */
  shortlist: ReactNode;
  /** True when the research content renders the Next button itself, beside Run research. */
  nextInResearch?: boolean;
  overviewRun: ResearchRunView | null;
}) {
  const { organization: org, observations, qualification: q } = detail;
  const isOverview = tab === "overview";
  const groups = FIELD_GROUPS.map((group) => ({
    group,
    rows: observations.filter((o) => metaFor(o.column).group === group),
  })).filter((g) => g.rows.length > 0);
  const researched = stages.some((st) => st.label === "AI research" && st.done);
  const drafted = stages.some((st) => st.label === "Outreach" && st.done);
  const approved = stages.some((st) => st.label === "Approval" && st.done);
  const nextStep = !researched
    ? "Run targeted research before outreach."
    : !drafted
      ? "Review verified findings before drafting outreach."
      : approved
        ? "Use the approved draft and brief for a first conversation."
        : "Review the draft and approve it once evidence checks hold.";
  const states = org.states ?? [];
  const historical = org.rosterStatus === "historical_only" && (
    <Notice tone="warning" title="Historical only">
      This organization is not on the current CMS roster. Facts below are from the last roster that
      listed it.
    </Notice>
  );

  const nextKey = nextTab(tab);
  const next = nextKey ? { href: tabHref(nextKey), label: TAB_LABEL[nextKey] } : undefined;
  // Shortlist and the primary action belong to Overview only; the other tabs carry just the Next
  // button (on Research, beside Run research when the live controls render it there).
  const headerActions = isOverview ? (
    <OrgHeaderActions
      shortlist={shortlist}
      primaryHref={tabHref(drafted || researched ? "outreach" : "research")}
      primaryLabel={
        drafted ? "Open outreach" : researched ? "Draft outreach" : "Research this account"
      }
      next={next}
    />
  ) : next && !(tab === "research" && nextInResearch) ? (
    <NextStageButton href={next.href} label={next.label} />
  ) : null;
  return (
    <article
      className={
        isOverview
          ? styles.page
          : tab === "research"
            ? researchStyles.page
            : tab === "people"
              ? peopleStyles.page
              : tab === "opportunities"
                ? opportunityStyles.page
                : tab === "outreach"
                  ? outreachStyles.page
                  : tab === "activity"
                    ? activityStyles.page
                    : undefined
      }
      aria-label={org.name}
    >
      <PageHeader
        title={org.name}
        crumbs={[{ label: "All prospects", href: backHref }, { label: org.name }]}
        sub={
          <span className="org-chips">
            <span className="mono">{org.externalId}</span>
            <RosterStatusBadge status={org.rosterStatus} />
            <Badge>{trackLabel(org.track, org.basicLevel)}</Badge>
            {states.length > 0 ? (
              <span className="meta">
                <MapPin size={14} aria-hidden /> {states.join(", ")}
              </span>
            ) : null}
            {!isOverview && detail.qualification.indicators.scale.nAb !== null ? (
              <span className="meta">
                <Users size={14} aria-hidden />{" "}
                {detail.qualification.indicators.scale.nAb.toLocaleString("en-US")} beneficiaries
              </span>
            ) : null}
          </span>
        }
      />
      {isOverview ? historical : null}
      <TabBar active={tab} hrefFor={tabHref} />
      {isOverview ? null : (
        <>
          {historical}
          {headerActions ? <div className="org-toolbar">{headerActions}</div> : null}
        </>
      )}

      {tab === "research"
        ? research
        : tab === "people"
          ? people
          : tab === "opportunities"
            ? opportunities
            : tab === "outreach"
              ? outreach
              : tab === "activity"
                ? activity
                : null}
      {isOverview ? (
        <>
          <AccountContext q={q} actions={headerActions} />
          <div className={styles.columns}>
            <div className={styles.stack}>
              <Section
                title="Account qualification summary"
                icon={<Gauge size={22} aria-hidden />}
                id="qualification-summary"
                tone="panel"
              >
                <QualificationSummary q={q} />
              </Section>
              <Section
                title="Qualification by dimension"
                icon={<Layers size={22} aria-hidden />}
                id="dims"
                tone="panel"
              >
                <DimensionBars q={q} />
              </Section>
              <Section
                title="Remaining evidence gaps"
                icon={<ScanSearch size={22} aria-hidden />}
                id="evidence-gaps"
                tone="panel"
              >
                <RemainingEvidenceGaps q={q} />
              </Section>
              <Section
                title="Supporting information"
                icon={<FolderOpen size={22} aria-hidden />}
                id="supporting-info"
                tone="panel"
              >
                <OverviewDisclosure title="Methodology" icon={<FileText size={18} aria-hidden />}>
                  <MethodologyPanel q={q} detail={detail} />
                </OverviewDisclosure>
                <OverviewDisclosure
                  title="Source citations"
                  icon={<Layers size={18} aria-hidden />}
                >
                  <CitationsCard
                    citations={detail.citations}
                    policyVersion={q.policyVersion}
                    hypotheses={q.hypotheses}
                  />
                </OverviewDisclosure>
                <OverviewDisclosure
                  title="ACO participants"
                  icon={<Users size={18} aria-hidden />}
                  count={detail.participants.count}
                >
                  <ParticipantsPanel detail={detail} />
                </OverviewDisclosure>
                <OverviewDisclosure
                  title="Roster records"
                  icon={<Database size={18} aria-hidden />}
                >
                  <RosterRecord detail={detail} groups={groups} />
                </OverviewDisclosure>
              </Section>
            </div>
            <div className={styles.stack}>
              <StrategicOpportunity
                q={q}
                run={overviewRun}
                nextStep={nextStep}
                opportunitiesHref={tabHref("opportunities")}
                outreachHref={tabHref("outreach")}
              />
              {notes}
            </div>
          </div>
        </>
      ) : null}
    </article>
  );
}

function OverviewDisclosure({
  title,
  icon,
  count,
  children,
}: {
  title: string;
  icon: ReactNode;
  count?: number | null;
  children: ReactNode;
}) {
  return (
    <details className={styles.accordion}>
      <summary>
        {icon}
        <span className={styles.accordionTitle}>{title}</span>
        {count !== undefined ? (
          <span className="num muted">{count === null ? "—" : count.toLocaleString("en-US")}</span>
        ) : null}
        <ChevronDown size={16} className={styles.chevron} aria-hidden />
      </summary>
      <div className={styles.accordionBody}>{children}</div>
    </details>
  );
}

function RosterRecord({
  detail,
  groups,
}: {
  detail: DetailView;
  groups: { group: string; rows: DetailView["observations"] }[];
}) {
  const { organization: org, source, observations } = detail;
  const sourceHref = safeHttpUrl(source.sourceUrl);
  const history = org.nameHistory.map((h) => h.name);
  const priorNames = history.filter((n) => n !== org.name);
  return (
    <div className="stack">
      <dl className="facts">
        <dt>Dataset</dt>
        <dd>CMS Medicare Shared Savings Program — PY2026 ACO roster</dd>
        <dt>Source file</dt>
        <dd className="break">
          {sourceHref ? (
            <a href={sourceHref} target="_blank" rel="noopener noreferrer">
              data.cms.gov <ExternalLink size={11} aria-hidden />
            </a>
          ) : (
            source.sourceUrl
          )}
        </dd>
        <dt>Snapshot</dt>
        <dd>
          <SnapshotStatusBadge status={source.status} />
        </dd>
        <dt>Retrieved</dt>
        <dd>{formatTimestamp(source.retrievedAt)}</dd>
        <dt>Source row</dt>
        <dd>{source.rowNumber ?? "—"}</dd>
        <dt>Row hash</dt>
        <dd className="mono" title={source.rowHash ?? undefined}>
          {shortHash(source.rowHash)}
        </dd>
        <dt>Parser</dt>
        <dd className="mono">{source.parserVersion}</dd>
        <dt>Content hash</dt>
        <dd className="mono" title={source.inputSha256 ?? undefined}>
          {shortHash(source.inputSha256)}
        </dd>
        <dt>Provenance</dt>
        <dd>
          {source.provenanceKind === "original" ? (
            "Original CMS file, SHA-256 verified"
          ) : (
            <>
              Sanitized fixture derived from the CMS file (original{" "}
              <span className="mono" title={source.originalSha256 ?? undefined}>
                {shortHash(source.originalSha256)}
              </span>
              )
            </>
          )}
        </dd>
      </dl>
      <p className="privacy">
        Contact and address columns in the CMS file are discarded at import and never stored.
      </p>
      {priorNames.length > 0 ? (
        <section className="card">
          <h2>Name history</h2>
          <ul className="plain">
            {history.map((n) => (
              <li key={n}>
                {n}
                {n === org.name ? <span className="muted"> (current)</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {groups.map(({ group, rows }) => (
        <details key={group} className="card disclosure">
          <summary>
            <h2 id={`g-${group}`}>{group}</h2>
          </summary>
          <table className="kv">
            <thead className="sr-only">
              <tr>
                <th scope="col">Attribute</th>
                <th scope="col">Value</th>
                <th scope="col">Source column</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ column, cell }) => {
                const meta = metaFor(column);
                const rendered = renderCell(column, cell);
                return (
                  <tr key={column}>
                    <th scope="row">
                      {meta.label}
                      {meta.note ? <span className="note">{meta.note}</span> : null}
                    </th>
                    <td>
                      {rendered.kind === "link" ? (
                        <a href={rendered.href} target="_blank" rel="noopener noreferrer nofollow">
                          {rendered.text} <ExternalLink size={11} aria-hidden />
                        </a>
                      ) : rendered.kind === "state" ? (
                        <span className="state">
                          <Badge tone="neutral">{rendered.label}</Badge>
                          {rendered.raw ? <span className="raw">raw: {rendered.raw}</span> : null}
                        </span>
                      ) : (
                        rendered.text
                      )}
                    </td>
                    <td className="mono muted">{column}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      ))}
      {observations.length === 0 ? (
        <Notice tone="warning" title="No source observations stored for this record" />
      ) : null}
    </div>
  );
}
