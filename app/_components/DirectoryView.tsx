"use client";

import {
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import { formatInt, formatUsdCompact } from "../_lib/format";
import { trackLabel } from "../_lib/labels";
import {
  type DirectoryPageView,
  type DirectoryQuery,
  type DirectoryRow,
  PAGE_SIZE,
} from "../_lib/view";
import { AccountsHeader } from "./AccountsHeader";
import styles from "./DirectoryView.module.css";
import discoveryStyles from "./DiscoveryView.module.css";
import { Meter } from "./kit";
import { Badge, EmptyState, Notice, RosterStatusBadge } from "./ui";

function Geography({ states, organization }: { states: string[]; organization: string }) {
  const id = useId();
  if (states.length === 0) return <span className="muted">—</span>;
  const shown = states.slice(0, 3);
  const rest = states.length - shown.length;
  return (
    <div className={styles.geography}>
      <span>{shown.join(", ")}</span>
      {rest > 0 ? (
        <>
          <button
            type="button"
            className={styles.moreStates}
            popoverTarget={id}
            aria-label={`+${rest} states for ${organization}`}
          >
            +{rest}
          </button>
          <section
            id={id}
            popover="auto"
            className={styles.statePanel}
            aria-label="Full state list"
          >
            {states.join(", ")}
          </section>
        </>
      ) : null}
    </div>
  );
}

function FitCell({ row }: { row: DirectoryRow }) {
  const q = row.q;
  if (!q.rankable) return <span className="muted">Not ranked</span>;
  if (q.observedFit === null)
    return (
      <span
        className={discoveryStyles.metric}
        title="Evidence coverage is below 30%, so no observed fit is shown"
      >
        <span className="sub">Not enough evidence</span>
        <Meter value={null} label="Observed fit" />
      </span>
    );
  return (
    <span
      className={discoveryStyles.metric}
      title={`Policy range ${q.lowerBound.toFixed(0)}–${q.upperBound.toFixed(0)} (unknown evidence counted as 0 and as 100)`}
    >
      <span className="num">
        {q.observedFit}
        <span className="sr-only"> observed fit</span>
      </span>
      <Meter value={q.observedFit} label="Observed fit" />
    </span>
  );
}

function CoverageCell({ row }: { row: DirectoryRow }) {
  const q = row.q;
  return (
    <span className={discoveryStyles.metric}>
      <span className="num">{q.coverage}%</span>
      <Meter value={q.coverage} tone="neutral" label="Evidence coverage" />
      {row.research ? (
        <span className="sub num">
          Eligible facts {row.research.eligible}/{row.research.facts}
        </span>
      ) : (
        <span className="sub">CMS data only</span>
      )}
    </span>
  );
}

function ResearchCell({ row }: { row: DirectoryRow }) {
  return row.research ? <Badge tone="success">Researched</Badge> : <Badge>Not researched</Badge>;
}

function ScaleCell({ row }: { row: DirectoryRow }) {
  const n = row.q.scale.nAb;
  if (n === null) return <span className="muted">Unknown</span>;
  return <span className="num">{formatInt(n)}</span>;
}

function FinancialCell({ row }: { row: DirectoryRow }) {
  const q = row.q;
  if (q.earnSaveLoss === null) return <span className="muted">Unknown</span>;
  switch (q.financial) {
    case "earned_payments":
      return <span className="num">{formatUsdCompact(q.earnSaveLoss)}</span>;
    case "no_positive_result":
      return (
        <span className="muted num">
          No earned savings
          <span className="sub">{formatUsdCompact(q.earnSaveLoss)} net</span>
        </span>
      );
    default:
      return <span className="muted">Unknown</span>;
  }
}

const SORT_LABELS = {
  qualification: "Evidence-aware rank",
  fit: "Observed fit",
  scale: "Assigned beneficiaries",
  name: "Name",
} as const;

/**
 * Prospect directory. Presentational: it owns no data source. Observed fit and evidence coverage are
 * always shown separately; an unscored organization shows an em dash, never zero.
 */
export function DirectoryView({
  accountsBase,
  page,
  query,
  onQuery,
  hrefFor,
  emptyHint,
}: {
  accountsBase: string;
  page: DirectoryPageView | undefined;
  query: DirectoryQuery;
  onQuery: (patch: Partial<DirectoryQuery>) => void;
  hrefFor: (row: DirectoryRow) => string;
  emptyHint?: ReactNode;
}) {
  const [text, setText] = useState(query.search);
  const rankingInfoId = useId();
  useEffect(() => setText(query.search), [query.search]);
  useEffect(() => {
    if (text === query.search) return;
    const id = setTimeout(() => onQuery({ search: text, offset: 0 }), 250);
    return () => clearTimeout(id);
  }, [text, query.search, onQuery]);

  const qualFiltered =
    query.evidence !== "" || query.financial !== "" || query.vbc !== "" || query.minScale !== 0;
  const filtered = query.search !== "" || query.state !== "" || query.track !== "" || qualFiltered;
  const from = page && page.total > 0 ? query.offset + 1 : 0;
  const to = page ? Math.min(query.offset + PAGE_SIZE, page.total) : 0;
  const historical = query.status === "historical_only";

  const clearAll = () => {
    setText("");
    onQuery({
      search: "",
      state: "",
      track: "",
      evidence: "",
      financial: "",
      vbc: "",
      minScale: 0,
      offset: 0,
    });
  };
  const chips: { label: string; clear: () => void }[] = [];
  if (query.search)
    chips.push({
      label: `Search: ${query.search}`,
      clear: () => {
        setText("");
        onQuery({ search: "", offset: 0 });
      },
    });
  if (query.state)
    chips.push({ label: `State: ${query.state}`, clear: () => onQuery({ state: "", offset: 0 }) });
  if (query.track)
    chips.push({
      label: `Track: ${query.track.toUpperCase()}`,
      clear: () => onQuery({ track: "", offset: 0 }),
    });
  if (query.evidence)
    chips.push({ label: "Has PY2024 results", clear: () => onQuery({ evidence: "", offset: 0 }) });
  if (query.financial)
    chips.push({
      label: "Earned savings (PY2024)",
      clear: () => onQuery({ financial: "", offset: 0 }),
    });
  if (query.vbc)
    chips.push({
      label: "Differentiating VBC signals",
      clear: () => onQuery({ vbc: "", offset: 0 }),
    });
  if (query.minScale)
    chips.push({
      label: `Scale ${query.minScale === 50 ? "5,000+" : query.minScale === 75 ? "15,000+" : "50,000+"}`,
      clear: () => onQuery({ minScale: 0, offset: 0 }),
    });
  return (
    <div className={styles.page}>
      <AccountsHeader base={accountsBase} active="prospects" />
      <section className={`card ${styles.results}`} aria-labelledby="dir-title">
        <header className={styles.heading}>
          <h2 id="dir-title">
            <Users size={22} strokeWidth={1.75} aria-hidden /> All prospects
          </h2>
          <button
            type="button"
            className={styles.infoButton}
            popoverTarget={rankingInfoId}
            aria-label="Ranking and data sources"
          >
            <Info size={16} aria-hidden />
          </button>
          <section
            id={rankingInfoId}
            popover="auto"
            className={styles.infoPanel}
            aria-label="Ranking and data sources"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the ranking details.
            tabIndex={0}
          >
            <h3>Ranking and data sources</h3>
            <p>CMS 2026 roster, PY2024 results</p>
            <ul className="plain">
              <li>
                <strong>Evidence-aware rank</strong> uses the conservative lower bound. Unknown
                evidence counts as zero for this ranking.
              </li>
              <li>
                <strong>Observed fit</strong> uses known evidence and is shown when coverage reaches
                30%. Low coverage can overstate fit.
              </li>
              <li>
                <strong>Evidence coverage</strong> measures the share of policy weights supported by
                evidence. Eligible counts show which research findings qualify for scoring.
              </li>
              <li>
                <strong>Earned savings</strong> are historical shared savings from PY2024.
                Procurement budgets are unknown.
              </li>
              <li>
                <strong>Historical organizations</strong> appeared on an earlier roster and are
                absent from the current one.
              </li>
            </ul>
          </section>
          <p className={styles.resultCount} aria-live="polite">
            {page
              ? page.total === 0
                ? "0 organizations"
                : `Showing ${formatInt(from)}–${formatInt(to)} of ${formatInt(page.total)} organizations`
              : "Loading…"}
          </p>
        </header>

        <search className={styles.toolbar}>
          <label className={`search ${styles.search}`}>
            <span className="sr-only">Search by organization name or ACO ID</span>
            <Search size={15} aria-hidden />
            <input
              type="search"
              value={text}
              placeholder="Search name or ACO ID"
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <select
            className={styles.stateFilter}
            aria-label="State"
            value={query.state}
            onChange={(e) => onQuery({ state: e.target.value, offset: 0 })}
          >
            <option value="">All states</option>
            {(page?.facets.states ?? []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            className={styles.trackFilter}
            aria-label="Track"
            value={query.track}
            onChange={(e) =>
              onQuery({ track: e.target.value as DirectoryQuery["track"], offset: 0 })
            }
          >
            <option value="">All tracks</option>
            <option value="basic">BASIC{page ? ` (${page.facets.basic})` : ""}</option>
            <option value="enhanced">ENHANCED{page ? ` (${page.facets.enhanced})` : ""}</option>
          </select>
          <fieldset className="segmented">
            <legend className="sr-only">Roster status</legend>
            {(["active", "historical_only"] as const).map((status) => (
              <label key={status} className={query.status === status ? "on" : ""}>
                <input
                  type="radio"
                  name="roster-status"
                  checked={query.status === status}
                  onChange={() => onQuery({ status, offset: 0 })}
                />
                {status === "active" ? "Active" : "Historical"}
              </label>
            ))}
          </fieldset>
          <select
            className={styles.sort}
            aria-label="Sort by"
            value={query.sort}
            onChange={(e) => onQuery({ sort: e.target.value as DirectoryQuery["sort"], offset: 0 })}
          >
            {(Object.keys(SORT_LABELS) as (keyof typeof SORT_LABELS)[]).map((k) => (
              <option key={k} value={k}>
                {SORT_LABELS[k]}
              </option>
            ))}
          </select>
          <details className="more-filters">
            <summary className="btn">
              <SlidersHorizontal size={14} aria-hidden /> More filters{qualFiltered ? " •" : ""}
            </summary>
            <div className="more-panel">
              <label className="field">
                <span>Evidence</span>
                <select
                  value={query.evidence}
                  onChange={(e) =>
                    onQuery({ evidence: e.target.value as DirectoryQuery["evidence"], offset: 0 })
                  }
                >
                  <option value="">All organizations</option>
                  <option value="py2024">Has PY2024 results</option>
                </select>
              </label>
              <label className="field">
                <span>Financial</span>
                <select
                  value={query.financial}
                  onChange={(e) =>
                    onQuery({ financial: e.target.value as DirectoryQuery["financial"], offset: 0 })
                  }
                >
                  <option value="">Any</option>
                  <option value="earned">Earned savings (PY2024)</option>
                </select>
              </label>
              <label className="field">
                <span>Value-based care</span>
                <select
                  value={query.vbc}
                  onChange={(e) =>
                    onQuery({ vbc: e.target.value as DirectoryQuery["vbc"], offset: 0 })
                  }
                >
                  <option value="">Any</option>
                  <option value="differentiated">Differentiating signals</option>
                </select>
              </label>
              <label className="field">
                <span>Scale</span>
                <select
                  value={query.minScale}
                  onChange={(e) =>
                    onQuery({
                      minScale: Number(e.target.value) as DirectoryQuery["minScale"],
                      offset: 0,
                    })
                  }
                >
                  <option value={0}>Any</option>
                  <option value={50}>5,000+ beneficiaries</option>
                  <option value={75}>15,000+ beneficiaries</option>
                  <option value={100}>50,000+ beneficiaries</option>
                </select>
              </label>
            </div>
          </details>
        </search>

        {chips.length > 0 ? (
          <ul className="chips-applied" aria-label="Applied filters">
            {chips.map((c) => (
              <li key={c.label} className="chip-x">
                {c.label}
                <button type="button" onClick={c.clear} aria-label={`Remove filter ${c.label}`}>
                  <X size={12} aria-hidden />
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>
                Clear all
              </button>
            </li>
          </ul>
        ) : null}

        {page?.truncated ? (
          <Notice tone="warning" title="Directory truncated">
            More organizations exist than this view can load. Narrow the filters.
          </Notice>
        ) : null}

        <section
          className={`tbl-wrap ${styles.tableScroll}`}
          aria-busy={page === undefined}
          aria-label="Prospect table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the table horizontally.
          tabIndex={0}
        >
          <table className={`tbl ${styles.table}`}>
            <caption className="sr-only">Prospect organizations</caption>
            <thead>
              <tr>
                <th scope="col">Organization</th>
                <th scope="col">Geography</th>
                <th scope="col">Observed fit</th>
                <th scope="col">Evidence coverage</th>
                <th scope="col" className="r">
                  Assigned beneficiaries <span className={styles.period}>PY2024</span>
                </th>
                <th scope="col" className="r">
                  Earned savings <span className={styles.period}>PY2024</span>
                </th>
                <th scope="col">Research</th>
                <th scope="col">
                  <span className="sr-only">Shortlist</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {page === undefined
                ? Array.from({ length: 8 }, (_, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton rows
                    <tr key={i} className="skeleton-row">
                      <td colSpan={8}>
                        <span className="skeleton" />
                      </td>
                    </tr>
                  ))
                : page.items.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <Link href={hrefFor(row)} className="org-link">
                          {row.name}
                        </Link>
                        <span className="sub">
                          {row.externalId} · {trackLabel(row.track, row.basicLevel)}
                          {row.rosterStatus === "historical_only" ? (
                            <>
                              {" "}
                              <RosterStatusBadge status="historical_only" />
                            </>
                          ) : null}
                        </span>
                      </td>
                      <td>
                        <Geography states={row.states} organization={row.name} />
                      </td>
                      <td>
                        <FitCell row={row} />
                      </td>
                      <td>
                        <CoverageCell row={row} />
                      </td>
                      <td className="r">
                        <ScaleCell row={row} />
                      </td>
                      <td className="r">
                        <FinancialCell row={row} />
                      </td>
                      <td>
                        <ResearchCell row={row} />
                      </td>
                      <td className={styles.shortlist}>
                        <span
                          className={row.shortlisted ? "star-on" : "star-off"}
                          role="img"
                          aria-label={row.shortlisted ? "On shortlist" : "Not on shortlist"}
                        >
                          <Star
                            size={16}
                            aria-hidden
                            fill={row.shortlisted ? "currentColor" : "none"}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </section>
        {page && page.total === 0 ? (
          filtered ? (
            <EmptyState title="No organizations match these filters">
              Try a different search, state or track, or clear the filters.
            </EmptyState>
          ) : (
            <EmptyState
              title={historical ? "No historical organizations" : "No roster imported yet"}
            >
              {emptyHint}
            </EmptyState>
          )
        ) : null}

        {page && page.total > PAGE_SIZE ? (
          <nav className="pager" aria-label="Pagination">
            <button
              type="button"
              className="btn"
              disabled={query.offset === 0}
              onClick={() => onQuery({ offset: Math.max(0, query.offset - PAGE_SIZE) })}
            >
              <ChevronLeft size={14} aria-hidden /> Previous
            </button>
            <span className="num">
              {from}–{to} of {page.total}
            </span>
            <button
              type="button"
              className="btn"
              disabled={query.offset + PAGE_SIZE >= page.total}
              onClick={() => onQuery({ offset: query.offset + PAGE_SIZE })}
            >
              Next <ChevronRight size={14} aria-hidden />
            </button>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
