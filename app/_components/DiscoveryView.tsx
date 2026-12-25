"use client";

import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Info,
  MoreHorizontal,
  Star,
  Target,
  Telescope,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { freshnessLabel } from "../../domain/discovery/freshness";
import {
  type Decision,
  DISMISS_REASONS,
  REVIEW_LABEL,
  type ReviewState,
} from "../../domain/discovery/review";
import {
  allocationOf,
  describeStrategy,
  MAX_BATCH_SIZE,
  MIN_BATCH_SIZE,
  SCALE_TIERS,
  type Strategy,
  summarizeStrategy,
} from "../../domain/discovery/strategy";
import type { DiscoveryRowView, InboxView, ResearchGate } from "../../domain/discovery/view";
import { formatInt, formatUsdCompact } from "../../domain/qualification/format";
import { AccountsHeader } from "./AccountsHeader";
import styles from "./DiscoveryView.module.css";
import { Meter } from "./kit";
import { RestrictionList } from "./RestrictionList";
import { Badge, EmptyState, Notice, Spinner } from "./ui";

const TABS: ReviewState[] = ["new", "escalated", "saved", "dismissed"];
const TAB_LABEL: Record<ReviewState, string> = {
  new: "New",
  escalated: "Escalated",
  saved: "Saved",
  dismissed: "Dismissed",
};
const dateLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export type DiscoveryViewProps = {
  accountsBase: string;
  /** undefined = loading. */
  inbox: InboxView | undefined;
  error?: string | null;
  strategy: Strategy;
  onStrategy: (s: Strategy) => void;
  /** Qualification strategy editor, shown inside the strategy card while editing. */
  qualificationEditor?: ReactNode;
  onRun: () => Promise<string | null>;
  onReview: (row: DiscoveryRowView, decision: Decision, reasonCode?: string) => Promise<void>;
  gate: ResearchGate | null;
  orgHref: (row: DiscoveryRowView) => string;
  /** Shown when the data is a read-only fixture, not the signed-in workspace. */
  previewNote?: string;
};

export function DiscoveryView(p: DiscoveryViewProps) {
  const tabsId = useId();
  const [tab, setTab] = useState<ReviewState>("new");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: "neutral" | "warning" | "error";
    text: string;
  } | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const alloc = allocationOf(p.strategy);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const note = await p.onRun();
      if (note) setMessage({ tone: "neutral", text: note });
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Discovery failed." });
    } finally {
      setBusy(false);
    }
  };
  const decide = async (row: DiscoveryRowView, d: Decision, reason?: string) => {
    setRowError(null);
    try {
      await p.onReview(row, d, reason);
    } catch (e) {
      setRowError(e instanceof Error ? e.message : "Could not save that decision.");
    }
  };

  const inbox = p.inbox;
  const gate = p.gate;
  const rows = (p.inbox?.rows ?? []).filter((r) => r.review.state === tab);
  const latest = p.inbox?.latestBatch ?? null;
  const set = (patch: Partial<Strategy>) => p.onStrategy({ ...p.strategy, ...patch });

  return (
    <div className="discovery-page">
      <AccountsHeader base={p.accountsBase} active="discovery" />
      {p.previewNote ? (
        <Notice compact title="In-memory preview">
          {p.previewNote}
        </Notice>
      ) : null}

      <section className="card disc-strategy" aria-label="Acquisition strategy">
        <div className="disc-strategy-head">
          <div className="disc-strategy-main">
            <h2>
              <Target size={22} strokeWidth={1.75} className={styles.strategyIcon} aria-hidden />
              Acquisition strategy
            </h2>
            <p className="disc-sentence">{describeStrategy(p.strategy)}</p>
            <p className="disc-meta">
              {p.strategy.batchSize} per batch · {alloc.exploration} exploration · {alloc.followUp}{" "}
              follow-up · No AI cost
            </p>
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn"
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              {editing ? "Done" : "Edit strategy"}
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>
              {busy ? (
                <>
                  <Spinner />
                  Running…
                </>
              ) : (
                "Run discovery"
              )}
            </button>
          </div>
        </div>
        {editing ? <StrategyForm strategy={p.strategy} set={set} /> : null}
        {editing ? p.qualificationEditor : null}
      </section>

      {message ? (
        <Notice
          tone={message.tone}
          title={message.tone === "error" ? "Discovery failed" : "Discovery"}
        >
          {message.text}
        </Notice>
      ) : null}
      {p.error ? (
        <Notice tone="error" title="Could not load discovery">
          {p.error}
        </Notice>
      ) : null}
      {gate && !gate.canStart ? (
        <details className={`disc-gate ${styles.gate}`}>
          <summary>
            <AlertTriangle size={16} aria-hidden />
            <span>
              <strong>
                {gate.restrictions.map((r) => r.title).join(" · ") || "Research is blocked"}
              </strong>
              {" · "}${(gate.remainingMicros / 1_000_000).toFixed(2)} remaining ·{" "}
              {gate.realRunsStarted}/{gate.realRunsLimit} runs
            </span>
            <Info size={16} aria-hidden />
            <span className="sr-only">Research availability details</span>
          </summary>
          <RestrictionList restrictions={gate.restrictions} />
          <p>
            Each run reserves ${(gate.reservePerRunMicros / 1_000_000).toFixed(2)} of the dollar
            budget before it starts. You can still review, save and dismiss accounts.
          </p>
        </details>
      ) : null}
      {rowError ? (
        <Notice tone="warning" title="Not saved">
          {rowError}
        </Notice>
      ) : null}

      {inbox === undefined ? (
        <p className="muted" role="status">
          Loading discovery…
        </p>
      ) : (
        <>
          <section className="card disc-inbox" aria-label="Discovery inbox">
            <header className="disc-inbox-head">
              <h2>Latest discovery batch</h2>
              {latest ? (
                <div className={styles.batchMeta}>
                  <p className="disc-batch muted">
                    {dateLabel(latest.createdAt)} · {latest.resultCount} account
                    {latest.resultCount === 1 ? "" : "s"} · {latest.filled.exploration} exploration,{" "}
                    {latest.filled.followUp} follow-up
                    {latest.resultCount < latest.requested
                      ? ` · ${latest.requested} requested`
                      : ""}
                  </p>
                  {latest.notes.length > 0 ? (
                    <details className="disc-batch-info">
                      <summary title="Discovery batch details">
                        <Info size={16} aria-hidden />
                        <span className="sr-only">Discovery batch details</span>
                      </summary>
                      <ul className="plain">
                        {latest.notes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              ) : null}
            </header>
            <div className={`disc-tabs ${styles.tabs}`} role="tablist" aria-label="Review status">
              {TABS.map((k, index) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  id={`${tabsId}-${k}`}
                  aria-selected={tab === k}
                  aria-controls={`${tabsId}-panel`}
                  tabIndex={tab === k ? 0 : -1}
                  onClick={() => setTab(k)}
                  onKeyDown={(event) => {
                    const target =
                      event.key === "Home"
                        ? TABS[0]
                        : event.key === "End"
                          ? TABS.at(-1)
                          : event.key === "ArrowRight"
                            ? TABS[(index + 1) % TABS.length]
                            : event.key === "ArrowLeft"
                              ? TABS[(index + TABS.length - 1) % TABS.length]
                              : undefined;
                    if (!target) return;
                    event.preventDefault();
                    setTab(target);
                    document.getElementById(`${tabsId}-${target}`)?.focus();
                  }}
                >
                  {TAB_LABEL[k]} <span className="num">{inbox.counts[k]}</span>
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
              {rows.length === 0 ? (
                <EmptyState
                  icon={<Telescope size={18} strokeWidth={1.75} aria-hidden />}
                  title={
                    tab === "new" && !latest
                      ? "No discovery batch yet"
                      : `Nothing in ${TAB_LABEL[tab].toLowerCase()}`
                  }
                >
                  {tab === "new" && !latest
                    ? "Choose Run discovery to select the first accounts from your strategy."
                    : tab === "new"
                      ? "Every account in recent batches has been reviewed. Run discovery for the next set."
                      : "Accounts appear here after you review them."}
                </EmptyState>
              ) : (
                <section
                  className={styles.tableScroll}
                  aria-label="Discovery account results"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to focus and scroll the table.
                  tabIndex={0}
                >
                  <table className={`table ${styles.table}`}>
                    <thead>
                      <tr>
                        <th scope="col">Organization</th>
                        <th scope="col">Type</th>
                        <th scope="col" className={styles.numeric}>
                          Beneficiaries <span className={styles.period}>PY2024</span>
                        </th>
                        <th scope="col" className={styles.numeric}>
                          Earned savings <span className={styles.period}>PY2024</span>
                        </th>
                        <th scope="col">Observed fit</th>
                        <th scope="col">Evidence coverage</th>
                        <th scope="col">Research</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <Row
                          key={r.key}
                          r={r}
                          open={open === r.key}
                          toggle={() => setOpen(open === r.key ? null : r.key)}
                          decide={decide}
                          gate={p.gate}
                          href={p.orgHref(r)}
                        />
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              {inbox.truncated ? (
                <p className="muted disc-truncated">
                  Showing the first {inbox.rows.length} accounts.
                </p>
              ) : null}
            </div>
          </section>

          {inbox.batches.length > 1 ? (
            <details className="disclosure" style={{ marginTop: 16 }}>
              <summary>
                <h2>Earlier batches</h2>
              </summary>
              <ul className="plain">
                {inbox.batches.slice(1).map((b) => (
                  <li key={b.id}>
                    {dateLabel(b.createdAt)} · {b.resultCount} of {b.requested} accounts ·{" "}
                    {summarizeStrategy(b.strategy)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}

function Row({
  r,
  open,
  toggle,
  decide,
  gate,
  href,
}: {
  r: DiscoveryRowView;
  open: boolean;
  toggle: () => void;
  decide: (row: DiscoveryRowView, d: Decision, reason?: string) => Promise<void>;
  gate: ResearchGate | null;
  href: string;
}) {
  const state = r.review.state;
  const fit = r.current.observedFit;
  const research = r.current.research;
  const starred = state === "saved" || state === "escalated";
  const tone =
    r.current.freshness.kind === "recent"
      ? "success"
      : r.current.freshness.kind === "review_due"
        ? "warning"
        : "neutral";
  return (
    <>
      <tr className={`disc-account ${styles.accountRow}`}>
        <td>
          <div className="disc-org">
            <Link href={href} className={`org-link ${styles.orgName}`} title={r.name}>
              {r.name}
            </Link>
            <button
              type="button"
              className="icon-btn"
              aria-expanded={open}
              aria-label={`${open ? "Hide" : "Show"} selection rationale for ${r.name}`}
              onClick={toggle}
            >
              {open ? (
                <ChevronDown size={16} aria-hidden />
              ) : (
                <ChevronRight size={16} aria-hidden />
              )}
            </button>
          </div>
          <span className="sub">
            {r.externalId} ·{" "}
            {r.track === "enhanced" ? "ENHANCED" : r.track === "basic" ? "BASIC" : "Track unknown"}
          </span>
        </td>
        <td>
          {r.item ? (
            <span className={styles.type}>
              {r.item.category === "follow_up" ? "Follow-up" : "Exploration"}
            </span>
          ) : (
            <span className={styles.type}>Added directly</span>
          )}
        </td>
        <td className={`num ${styles.numeric}`}>
          {r.current.nAb === null ? (
            <span className="muted">Unavailable</span>
          ) : (
            formatInt(r.current.nAb)
          )}
        </td>
        <td className={`num ${styles.numeric}`}>
          {r.current.earnedSharedSavings === null ? (
            <span className="muted">
              —<span className="sr-only">No earned savings reported</span>
            </span>
          ) : (
            formatUsdCompact(r.current.earnedSharedSavings)
          )}
        </td>
        <td>
          <div className={styles.metric}>
            <span className={fit === null ? "sub" : "num"}>
              {fit === null ? "Not enough evidence" : fit}
            </span>
            <Meter value={fit} label="Observed fit" />
          </div>
        </td>
        <td>
          <div className={styles.metric}>
            <span className="num">{r.current.coverage}%</span>
            <Meter value={r.current.coverage} tone="neutral" label="Evidence coverage" />
            <span className="sub">
              {research ? `Eligible facts ${research.eligible}/${research.facts}` : "CMS data only"}
            </span>
          </div>
        </td>
        <td>
          <Badge tone={tone}>{freshnessLabel(r.current.freshness)}</Badge>
          {r.current.freshness.lastAttemptNote ? (
            <span className="sub">Last attempt {r.current.freshness.lastAttemptNote}</span>
          ) : null}
        </td>
        <td>
          <div className={styles.actions}>
            {state === "dismissed" ? (
              <button type="button" className="btn btn-sm" onClick={() => decide(r, "reopened")}>
                Reopen
              </button>
            ) : state === "escalated" ? (
              gate && !gate.canStart ? (
                <button
                  type="button"
                  className={`btn btn-sm ${styles.blockedAction}`}
                  disabled
                  title={gate.reason ?? undefined}
                >
                  Research blocked
                </button>
              ) : (
                <Link className={`btn btn-sm ${styles.reviewAction}`} href={href}>
                  Research
                </Link>
              )
            ) : (
              <button
                type="button"
                className={`btn btn-sm ${styles.reviewAction}`}
                onClick={() => decide(r, "escalated")}
              >
                Escalate
              </button>
            )}
            <button
              type="button"
              className={starred ? "star-on" : "star-off"}
              aria-pressed={starred}
              aria-label={
                starred ? `Remove ${r.name} from shortlist` : `Save ${r.name} to shortlist`
              }
              onClick={() => decide(r, starred ? "reopened" : "saved")}
            >
              <Star size={16} aria-hidden fill={starred ? "currentColor" : "none"} />
            </button>
            {state !== "dismissed" ? (
              <details className="row-menu">
                <summary aria-label={`More actions for ${r.name}`}>
                  <MoreHorizontal size={16} aria-hidden />
                </summary>
                <div className="row-menu-list">
                  {DISMISS_REASONS.map((d) => (
                    <button
                      key={d.code}
                      type="button"
                      onClick={() => decide(r, "dismissed", d.code)}
                    >
                      Dismiss: {d.label}
                    </button>
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        </td>
      </tr>
      {open ? (
        <tr className="disc-detail">
          <td colSpan={8} className={styles.detailCell}>
            <div className="disc-why">
              <p className={styles.detailName}>{r.name}</p>
              {r.item ? (
                <>
                  <div className="disc-why-col">
                    <h3>Why selected</h3>
                    <ul className="plain">
                      {r.item.rationale.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="disc-why-col">
                    <h3>Remaining unknowns</h3>
                    {r.item.unknowns.length > 0 ? (
                      <ul className="plain">
                        {r.item.unknowns.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">
                        Follow-up: review what changed since the last research.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className="muted disc-compare">
                  Added to your shortlist directly, not through a discovery batch.
                </p>
              )}
              <footer className="muted disc-compare disc-comparison">
                {r.item ? (
                  <>
                    <span>
                      At selection ({dateLabel(r.item.batchAt)}): fit{" "}
                      {r.item.snapshot.observedFit ?? "unknown"} · {r.item.snapshot.coverage}%
                      coverage
                    </span>
                    <span>
                      Current: fit {fit ?? "unknown"} · {r.current.coverage}% coverage
                    </span>
                  </>
                ) : null}
                <span>
                  Review state: {REVIEW_LABEL[state]}
                  {r.review.reasonCode
                    ? ` (${DISMISS_REASONS.find((d) => d.code === r.review.reasonCode)?.label ?? r.review.reasonCode})`
                    : ""}
                </span>
              </footer>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function StrategyForm({
  strategy,
  set,
}: {
  strategy: Strategy;
  set: (p: Partial<Strategy>) => void;
}) {
  const [states, setStates] = useState(strategy.states.join(", "));
  return (
    <div className="disc-form">
      <label className="field">
        <span>States (comma separated, blank for all)</span>
        <input
          value={states}
          onChange={(e) => setStates(e.target.value)}
          onBlur={() =>
            set({
              states: states
                .split(/[\s,]+/)
                .map((s) => s.trim().toUpperCase())
                .filter((s) => /^[A-Z]{2}$/.test(s)),
            })
          }
          placeholder="All states"
        />
      </label>
      <label className="field">
        <span>MSSP track</span>
        <select
          value={strategy.track}
          onChange={(e) => set({ track: e.target.value as Strategy["track"] })}
        >
          <option value="any">Any track</option>
          <option value="basic">BASIC</option>
          <option value="enhanced">ENHANCED</option>
        </select>
      </label>
      <label className="field">
        <span>Minimum scale (PY2024 assigned beneficiaries)</span>
        <select
          value={strategy.minScaleTier}
          onChange={(e) =>
            set({ minScaleTier: Number(e.target.value) as Strategy["minScaleTier"] })
          }
        >
          {SCALE_TIERS.map((t) => (
            <option key={t.tier} value={t.tier}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>
          Batch size ({MIN_BATCH_SIZE}-{MAX_BATCH_SIZE})
        </span>
        <input
          type="number"
          min={MIN_BATCH_SIZE}
          max={MAX_BATCH_SIZE}
          value={strategy.batchSize}
          onChange={(e) => set({ batchSize: Number(e.target.value) })}
        />
      </label>
      <label className="field">
        <span>Exploration share (%) · the rest is follow-up</span>
        <input
          type="number"
          min={0}
          max={100}
          value={strategy.explorationPct}
          onChange={(e) => set({ explorationPct: Number(e.target.value) })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={strategy.requireEarnedSavings}
          onChange={(e) => set({ requireEarnedSavings: e.target.checked })}
        />{" "}
        Earned positive shared savings (PY2024)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={strategy.requireDifferentiatedVbc}
          onChange={(e) => set({ requireDifferentiatedVbc: e.target.checked })}
        />{" "}
        Differentiated value-based care
      </label>
    </div>
  );
}
