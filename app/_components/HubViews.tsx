"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FileText,
  FlaskConical,
  type LucideIcon,
  Send,
  Star,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { hubStatus } from "../../domain/outreach/hubStatus";
import { formatTimestamp } from "../_lib/format";
import type {
  ActivityView,
  BudgetView,
  OrgRef,
  OutreachHubData,
  OutreachHubRow,
  OverviewData,
  ShortlistRow,
} from "../_lib/view";
import hub from "./HubViews.module.css";
import { Meter, PageHeader } from "./kit";
import { ResearchBudgetCard } from "./ResearchBudgetCard";
import { RestrictionList } from "./RestrictionList";
import styles from "./ShortlistPage.module.css";
import { Badge, Notice } from "./ui";

/** Serializable link config (server pages cannot pass functions to client components). */
export type OrgLinks = { base: string; by: "externalId" | "organizationId" };
const hrefOf = (l: OrgLinks, o: OrgRef) =>
  `${l.base}/${l.by === "externalId" ? o.externalId : o.organizationId}`;

export function ShortlistPage({
  rows,
  links,
  prospectsHref,
  onRemove,
  batch,
}: {
  rows: ShortlistRow[];
  links: OrgLinks;
  prospectsHref: string;
  /** Live only. The read-only preview has no shortlist to edit. */
  onRemove?: (row: ShortlistRow) => void;
  /** Live only: bounded decision-maker discovery for selected accounts. */
  batch?: { selected: ReadonlySet<string>; onToggle: (id: string) => void; controls: ReactNode };
}) {
  return (
    <div className={styles.page}>
      <PageHeader title="Shortlist" eyebrow="Account prioritization" />
      {rows.length === 0 ? (
        <section className={styles.empty} aria-labelledby="shortlist-empty">
          <div className={styles.emptyBody}>
            <Star size={48} strokeWidth={1.65} aria-hidden />
            <h2 id="shortlist-empty">Build your working list</h2>
            <p>Save promising accounts to research and pursue.</p>
            <Link href={prospectsHref} className="btn btn-primary">
              Explore prospects <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </section>
      ) : (
        <section className={`card ${styles.results}`} aria-labelledby="shortlist-count">
          <header className={styles.resultsHeader}>
            <h2 id="shortlist-count">
              <span className="num">{rows.length}</span> saved{" "}
              {rows.length === 1 ? "account" : "accounts"}
            </h2>
          </header>
          {batch ? <div className={styles.batch}>{batch.controls}</div> : null}
          <section
            className={`tbl-wrap ${styles.tableScroll}`}
            aria-label="Saved accounts table"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the table horizontally.
            tabIndex={0}
          >
            <table
              className={`tbl ${styles.table}${batch ? ` ${styles.selectable}` : ""}`}
              aria-labelledby="shortlist-count"
            >
              <thead>
                <tr>
                  {batch ? (
                    <th scope="col">
                      <span className="sr-only">Select for decision-maker discovery</span>
                    </th>
                  ) : null}
                  <th scope="col">Prospect</th>
                  <th scope="col">Observed fit</th>
                  <th scope="col">Evidence coverage</th>
                  <th scope="col">Research</th>
                  <th scope="col">Next action</th>
                  {onRemove ? (
                    <th scope="col">
                      <span className="sr-only">Remove</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.externalId}>
                    {batch ? (
                      <td>
                        <input
                          type="checkbox"
                          className={styles.select}
                          aria-label={`Select ${r.name} for decision-maker discovery`}
                          disabled={r.organizationId === null}
                          checked={
                            r.organizationId !== null && batch.selected.has(r.organizationId)
                          }
                          onChange={() =>
                            r.organizationId !== null && batch.onToggle(r.organizationId)
                          }
                        />
                      </td>
                    ) : null}
                    <td className="org-col">
                      <Link className="org-link" href={hrefOf(links, r)}>
                        {r.name}
                      </Link>
                      <span className="sub">
                        {r.externalId} · {r.states.join(", ")}
                      </span>
                    </td>
                    <td>
                      <div className={styles.metric}>
                        <span className={r.observedFit === null ? "muted" : "num"}>
                          {r.observedFit ?? "Not shown"}
                        </span>
                        <Meter value={r.observedFit} label="Observed fit" />
                      </div>
                    </td>
                    <td>
                      <div className={styles.metric}>
                        <span className="num">{r.coverage}%</span>
                        <Meter value={r.coverage} label="Evidence coverage" tone="neutral" />
                      </div>
                    </td>
                    <td>
                      {r.researched ? (
                        <Badge tone="warning">{r.disposition}</Badge>
                      ) : (
                        <span className="muted">Not researched</span>
                      )}
                    </td>
                    <td>
                      <Link
                        className={`btn btn-sm ${styles.nextAction}`}
                        href={`${hrefOf(links, r)}?tab=${r.researched ? "outreach" : "research"}`}
                      >
                        {r.researched ? "Review and draft outreach" : "Run research"}
                      </Link>
                    </td>
                    {onRemove ? (
                      <td className="r">
                        <button
                          type="button"
                          className={`star-on ${styles.remove}`}
                          onClick={() => onRemove(r)}
                          aria-label={`Remove ${r.name} from shortlist`}
                          title="Remove from shortlist"
                        >
                          <Star size={18} fill="currentColor" aria-hidden />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </section>
      )}
    </div>
  );
}

type HubFilter<T extends string> = { id: T; label: string; count: number };

function HubResults<T extends string>({
  label,
  filters,
  active,
  select,
  children,
}: {
  label: string;
  filters: readonly HubFilter<T>[];
  active: T;
  select: (id: T) => void;
  children: ReactNode;
}) {
  const id = useId();
  const panel = `${id}-results`;
  return (
    <section className={`card ${hub.results}`} aria-label={label}>
      <header>
        <div className={`disc-tabs ${hub.tabs}`} role="tablist" aria-label={label}>
          {filters.map(({ id: filter, label: name, count }, index) => (
            <button
              key={filter}
              id={`${id}-${filter}`}
              type="button"
              role="tab"
              aria-selected={active === filter}
              aria-controls={panel}
              tabIndex={active === filter ? 0 : -1}
              onClick={() => select(filter)}
              onKeyDown={(event) => {
                const last = filters.length - 1;
                const next =
                  event.key === "ArrowRight"
                    ? (index + 1) % filters.length
                    : event.key === "ArrowLeft"
                      ? (index + last) % filters.length
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? last
                          : null;
                if (next === null) return;
                const nextFilter = filters[next];
                if (!nextFilter) return;
                event.preventDefault();
                select(nextFilter.id);
                event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
              }}
            >
              {name} <span className="num">{count}</span>
            </button>
          ))}
        </div>
      </header>
      <div id={panel} role="tabpanel" aria-labelledby={`${id}-${active}`}>
        {children}
      </div>
    </section>
  );
}

function HubEmpty({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { href: string; label: string } | undefined;
}) {
  return (
    <div className={`${styles.empty} ${hub.empty}`}>
      <div className={styles.emptyBody}>
        <Icon size={48} strokeWidth={1.65} aria-hidden />
        <h2>{title}</h2>
        <p>{description}</p>
        {action ? (
          <Link href={action.href} className="btn btn-primary">
            {action.label} <ArrowRight size={15} aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function HubTable({
  label,
  className,
  children,
}: {
  label: string;
  className: string | undefined;
  children: ReactNode;
}) {
  return (
    <section
      className={`tbl-wrap ${styles.tableScroll}`}
      aria-label={`${label} table`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the table horizontally.
      tabIndex={0}
    >
      <table className={`tbl ${hub.table} ${className ?? ""}`} aria-label={label}>
        {children}
      </table>
    </section>
  );
}

const RESEARCH_TABS = [
  {
    id: "queue",
    label: "Queue",
    title: "No runs in the queue",
    description: "New research runs appear here while they’re in progress.",
  },
  {
    id: "completed",
    label: "Completed",
    title: "No completed runs",
    description: "Completed research runs will appear here.",
  },
  {
    id: "inconclusive",
    label: "Inconclusive",
    title: "No inconclusive runs",
    description: "Inconclusive and failed research runs will appear here.",
  },
] as const;

const RUN_STATES = {
  running: { label: "Running", tone: "neutral" },
  completed: { label: "Completed", tone: "success" },
  inconclusive: { label: "Inconclusive", tone: "warning" },
  failed: { label: "Failed", tone: "error" },
} as const;

export function ResearchHub({
  activity,
  links,
  budget,
}: {
  activity: ActivityView;
  links: OrgLinks;
  budget:
    | (NonNullable<OverviewData["budget"]> &
        Pick<BudgetView, "canStart" | "blockedReason" | "restrictions">)
    | null;
}) {
  const [tab, setTab] = useState<(typeof RESEARCH_TABS)[number]["id"]>("completed");
  const groups = {
    queue: activity.runs.filter((r) => r.status === "running"),
    completed: activity.runs.filter((r) => r.status === "completed"),
    inconclusive: activity.runs.filter((r) => r.status === "inconclusive" || r.status === "failed"),
  };
  const rows = groups[tab];
  const selected = RESEARCH_TABS.find((item) => item.id === tab) ?? RESEARCH_TABS[1];
  return (
    <div className={hub.page}>
      <PageHeader title="Research" eyebrow="Research workspace" />
      <div className={hub.researchLayout}>
        <HubResults
          label="Research status"
          filters={RESEARCH_TABS.map(({ id, label }) => ({ id, label, count: groups[id].length }))}
          active={tab}
          select={setTab}
        >
          {rows.length === 0 ? (
            <HubEmpty
              icon={FlaskConical}
              title={selected.title}
              description={selected.description}
              action={
                activity.runs.length === 0
                  ? { href: links.base, label: "Explore prospects" }
                  : undefined
              }
            />
          ) : (
            <HubTable label="Research records" className={hub.researchTable}>
              <thead>
                <tr>
                  <th scope="col">Organization</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="r">
                    Findings
                  </th>
                  <th scope="col">Researched</th>
                  <th scope="col">
                    <span className="sr-only">Open research</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const href = `${hrefOf(links, r)}?tab=research`;
                  const status = RUN_STATES[r.status];
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className={hub.organization}>
                          <FlaskConical size={18} strokeWidth={1.75} aria-hidden />
                          <div>
                            <Link className="org-link" href={href}>
                              {r.name}
                            </Link>
                            <span className="sub">{r.externalId}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </td>
                      <td className="r num">
                        {r.findings ?? <span className="muted">Not recorded</span>}
                      </td>
                      <td className="num">
                        {r.completedAt ? (
                          formatTimestamp(r.completedAt)
                        ) : (
                          <span className="muted">Not recorded</span>
                        )}
                      </td>
                      <td className="r">
                        <Link
                          className={`btn btn-sm ${hub.chevron}`}
                          href={href}
                          aria-label={`Open research for ${r.name}`}
                        >
                          <ChevronRight size={16} aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </HubTable>
          )}
        </HubResults>
        <ResearchBudgetCard
          budget={budget}
          unavailable="Preview replays recorded runs. Live budget is available in the signed-in workspace."
        >
          {budget && budget.restrictions.length > 0 ? (
            <div className={hub.budgetWarning}>
              <AlertTriangle size={16} aria-hidden />
              <RestrictionList restrictions={budget.restrictions} />
            </div>
          ) : null}
        </ResearchBudgetCard>
      </div>
    </div>
  );
}

const OUTREACH_TABS = [
  {
    id: "review",
    label: "Needs review",
    title: "No drafts need review",
    description: "Drafts awaiting review will appear here.",
  },
  {
    id: "approved",
    label: "Approved",
    title: "No approved drafts",
    description: "Drafts with a current approval will appear here.",
  },
  {
    id: "stale",
    label: "Stale",
    title: "No stale approvals",
    description: "Drafts that need re-approval will appear here.",
  },
  {
    id: "all",
    label: "All drafts",
    title: "No outreach drafts yet",
    description: "Research a prospect to prepare a draft.",
  },
] as const;

const APPROVAL_STATES = {
  approved: { label: "Approved", tone: "success", action: "Open brief" },
  review: { label: "Not approved", tone: "neutral", action: "Review draft" },
  stale: { label: "Re-approval needed", tone: "warning", action: "Review draft" },
  unchecked: { label: "Status not checked", tone: "neutral", action: "Open draft" },
} as const;

export function OutreachHub({
  data,
  links,
  researchHref,
}: {
  data: OutreachHubData;
  links: OrgLinks;
  researchHref: string;
}) {
  const [filter, setFilter] = useState<(typeof OUTREACH_TABS)[number]["id"]>("review");
  // One row per organization, each with the server's approval state for exactly that draft. Anything
  // the server did not evaluate is "unchecked": shown under All drafts, never as approved.
  const all = data.drafts;
  const statusOf = (d: OutreachHubRow) => hubStatus(d.approval);
  const groups = {
    review: all.filter((d) => statusOf(d) === "review"),
    approved: all.filter((d) => statusOf(d) === "approved"),
    stale: all.filter((d) => statusOf(d) === "stale"),
    all,
  };
  const unchecked = all.filter((d) => statusOf(d) === "unchecked").length;
  const rows = groups[filter];
  const empty =
    all.length === 0
      ? OUTREACH_TABS[3]
      : (OUTREACH_TABS.find((t) => t.id === filter) ?? OUTREACH_TABS[3]);
  return (
    <div className={hub.page}>
      <PageHeader title="Outreach" eyebrow="Customer engagement" />
      {unchecked > 0 ? (
        <Notice tone="neutral" title="Some drafts were not checked">
          Approval status is evaluated for the {data.checked} most recently drafted accounts.{" "}
          {unchecked} older draft{unchecked === 1 ? "" : "s"} appear under All drafts; open one to
          see its approval status.
        </Notice>
      ) : null}
      <HubResults
        label="Draft status"
        filters={OUTREACH_TABS.map(({ id, label }) => ({ id, label, count: groups[id].length }))}
        active={filter}
        select={setFilter}
      >
        {rows.length === 0 ? (
          <HubEmpty
            icon={Send}
            title={empty.title}
            description={empty.description}
            action={all.length === 0 ? { href: researchHref, label: "View research" } : undefined}
          />
        ) : (
          <HubTable label="Outreach drafts" className={hub.outreachTable}>
            <thead>
              <tr>
                <th scope="col">Prospect</th>
                <th scope="col">Latest version</th>
                <th scope="col">Updated</th>
                <th scope="col">Approval</th>
                <th scope="col">Next action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const s = statusOf(d);
                const approval = APPROVAL_STATES[s];
                const href = `${hrefOf(links, d)}?tab=outreach`;
                return (
                  <tr key={d.externalId}>
                    <td>
                      <div className={hub.organization}>
                        <FileText size={18} strokeWidth={1.75} aria-hidden />
                        <div>
                          <Link className="org-link" href={href}>
                            {d.name}
                          </Link>
                          <span className="sub">{d.externalId}</span>
                        </div>
                      </div>
                    </td>
                    <td className="num">
                      v{d.version}
                      <span className="sub">
                        {d.source === "human_edit" ? "human edit" : "model draft"}
                      </span>
                    </td>
                    <td className="num">{formatTimestamp(d.createdAt)}</td>
                    <td>
                      <Badge
                        tone={approval.tone}
                        icon={s === "approved" ? <CheckCircle2 size={12} aria-hidden /> : null}
                      >
                        {approval.label}
                      </Badge>
                    </td>
                    <td>
                      <Link className={`btn btn-sm ${hub.action}`} href={href}>
                        {approval.action}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </HubTable>
        )}
      </HubResults>
    </div>
  );
}
