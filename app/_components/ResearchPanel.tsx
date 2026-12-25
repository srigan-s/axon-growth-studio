"use client";

import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Filter,
  FlaskConical,
  Info,
  Layers,
  MinusCircle,
  Settings,
  Target,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { statusLabel } from "../../domain/qualification/status";
import type { Qualification } from "../../domain/qualification/types";
import { ATTRIBUTION_LABEL } from "../../domain/research/attribution";
import { usd } from "../../domain/research/budget";
import type { FindingAssessment } from "../../domain/research/evidence";
import type { Finding, SignalType } from "../../domain/research/types";
import { VERIFICATION_LABEL } from "../../domain/research/verification";
import { formatTimestamp, safeHttpUrl } from "../_lib/format";
import type { ResearchRunView } from "../_lib/view";
import { Drawer } from "./kit";
import styles from "./ResearchPanel.module.css";
import { Badge, EmptyState, Notice } from "./ui";

const SIGNAL_LABEL: Record<SignalType, string> = {
  leadership_change: "Leadership change",
  new_initiative: "New initiative",
  funding_or_investment: "Funding or investment",
  quality_performance_pressure: "Quality or performance pressure",
  risk_or_contract_change: "Risk or contract change",
  technology_initiative: "Technology initiative",
  workforce_or_capacity: "Workforce or capacity",
  administrative_hiring: "Administrative hiring",
  expansion_or_merger: "Expansion or merger",
  other: "Other signal",
};
const TOPIC_LABEL = {
  need: "Need",
  financial: "Financial",
  readiness: "Readiness",
  timing: "Timing",
  context: "Context",
} as const;

function whyIneligible(f: Finding, a: FindingAssessment): string {
  if (f.kind !== "fact")
    return `${f.kind === "inference" ? "Inference" : "Hypothesis"}: never scored`;
  if (f.confidence === "low") return "Low confidence";
  if (a.attribution.attribution !== "direct" && a.attribution.attribution !== "participant")
    return `${ATTRIBUTION_LABEL[a.attribution.attribution]}: shown, not scored`;
  if (a.attribution.corroborated === false)
    return "The ACO is named only in a source whose excerpt was not verified: shown, not scored";
  return VERIFICATION_LABEL[a.verification.outcome];
}

const STATUS_COPY: Record<ResearchRunView["status"], string> = {
  running: "Running",
  completed: "Completed",
  inconclusive: "Inconclusive",
  failed: "Failed",
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const dateMs = (d: string) =>
  Date.parse(d.length === 4 ? `${d}-01-01` : d.length === 7 ? `${d}-01` : d);

type Row = {
  f: Finding;
  a: FindingAssessment | undefined;
  fresh: "current" | "older" | "undated";
  type: "signal" | "fact" | "inference" | "hypothesis";
};

const attrTone = (k: string) =>
  k === "direct" || k === "participant" ? "success" : k === "unresolved" ? "warning" : "neutral";

function Step({ ok, label, note }: { ok: boolean; label: string; note?: string | undefined }) {
  return (
    <li className="dr-step">
      {ok ? (
        <CheckCircle2 size={16} className="ic-ok" aria-label="Yes" />
      ) : (
        <MinusCircle size={16} className="ic-no" aria-label="No" />
      )}
      <span>
        {label}
        {note ? <span className="sub">{note}</span> : null}
      </span>
    </li>
  );
}

function EvidenceDetail({
  row,
  related,
  contributesTo,
}: {
  row: Row;
  related: { title: string; basis: string }[];
  contributesTo: string | null;
}) {
  const { f, a } = row;
  const src = f.sources.find((x) => x.url === a?.verification.url) ?? f.sources[0];
  const href = src ? safeHttpUrl(src.url) : null;
  const v = a?.verification.outcome;
  const attr = a?.attribution.attribution;
  return (
    <>
      <p>
        {a?.eligible ? (
          <Badge tone="success">Eligible for scoring</Badge>
        ) : (
          <Badge tone="warning">Not eligible for scoring</Badge>
        )}{" "}
        <Badge tone="neutral">{TOPIC_LABEL[f.topic]}</Badge>
      </p>
      <p className="drawer-title">{f.statement}</p>
      <div className="dr-item">
        <div className="dr-k">Source</div>
        <div className="dr-v">
          {src ? (
            <>
              {src.title || hostOf(src.url)}
              {href ? (
                <>
                  {" "}
                  <a
                    className="link"
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                  >
                    {hostOf(src.url)} <ExternalLink size={11} aria-hidden />
                  </a>
                </>
              ) : null}
            </>
          ) : (
            "No source recorded"
          )}
        </div>
        <div className="dr-v num">
          Published {f.evidenceDate ?? "date unknown"} · Retrieved{" "}
          {src?.retrievedAt?.slice(0, 10) ?? "—"}
        </div>
      </div>
      {src?.excerpt ? (
        <div className="dr-item">
          <div className="dr-k">Supporting excerpt</div>
          <blockquote className="excerpt">“{src.excerpt}”</blockquote>
        </div>
      ) : null}
      <div className="dr-item">
        <div className="dr-k">How this finding was checked</div>
        <ul className="steps">
          <Step ok={f.sources.length > 0} label="Source discovered" />
          <Step
            ok={
              v !== undefined &&
              v !== "page_not_retrieved" &&
              v !== "unsupported_format" &&
              v !== "not_checked"
            }
            label="Content retrieved and checkable"
          />
          <Step
            ok={v === "verified"}
            label="Excerpt found in retrieved source"
            note={v ? VERIFICATION_LABEL[v] : "Not assessed"}
          />
          <Step
            ok={attr === "direct" || attr === "participant"}
            label="Attribution accepted"
            note={
              a
                ? `${ATTRIBUTION_LABEL[a.attribution.attribution]}. ${a.attribution.basis}`
                : "Not assessed"
            }
          />
          <Step
            ok={a?.eligible === true}
            label="Eligible for scoring"
            note={a && !a.eligible ? whyIneligible(f, a) : undefined}
          />
          <Step
            ok={contributesTo !== null}
            label="Sets a qualification dimension"
            note={
              contributesTo !== null
                ? `Counts toward ${contributesTo} under the deterministic policy.`
                : a?.eligible
                  ? "Eligible, but it does not set a dimension by itself (context, or the dimension has other inputs)."
                  : "Not applicable: the finding is not eligible."
            }
          />
        </ul>
        <p className="sub" style={{ marginTop: 8 }}>
          An excerpt found in the source shows the page says this. It does not prove the claim is
          correct; Growth Studio does not claim independent verification.
        </p>
      </div>
      {related.length > 0 ? (
        <div className="dr-item">
          <div className="dr-k">Related workflow opportunity</div>
          <ul className="plain">
            {related.map((r) => (
              <li key={r.title}>
                {r.title} <span className="sub">{r.basis}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function Sel({
  label,
  value,
  set,
  options,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

const DIMENSION_ICONS = { need: ClipboardList, readiness: Settings, timing: CalendarDays };
type ResearchDimension = Qualification["dimensions"][number] & {
  key: keyof typeof DIMENSION_ICONS;
};

function RatioRing({
  count,
  total,
  green = false,
}: {
  count: number;
  total: number;
  green?: boolean;
}) {
  const pct = total ? (count / total) * 100 : 0;
  return (
    <span
      className={`${styles.ratioRing}${green ? ` ${styles.greenRing}` : ""}`}
      data-ring
      style={{ "--ring-p": pct } as CSSProperties}
      aria-hidden="true"
    >
      <span>{total ? `${Math.round(pct)}%` : "—"}</span>
    </span>
  );
}

function percentageOfFindings(count: number, total: number) {
  return total ? `${Math.round((count / total) * 100)}% of findings` : "No findings";
}

function ResearchWidgets({
  total,
  eligible,
  scoring,
}: {
  total: number;
  eligible: number;
  scoring: number;
}) {
  const metrics = [
    { label: "Research findings", value: total, Icon: Layers },
    { label: "Eligible facts", value: eligible, Icon: CheckCircle2, ratio: true, green: true },
    { label: "Scoring facts", value: scoring, Icon: Target, ratio: true },
  ];
  return (
    <section className={styles.kpis} aria-label="Research counts">
      {metrics.map(({ label, value, Icon, ratio, green }) => (
        <div className={`card ${styles.kpi}`} key={label}>
          <Icon className={styles.kpiIcon} size={36} strokeWidth={1.75} aria-hidden />
          <div className={styles.kpiCopy}>
            <strong className="num">{value}</strong>
            <span>{label}</span>
            {ratio ? <span className="sr-only">{percentageOfFindings(value, total)}</span> : null}
          </div>
          {ratio ? <RatioRing count={value} total={total} green={green ?? false} /> : null}
        </div>
      ))}
    </section>
  );
}

const FINDING_FILTERS: {
  value: string;
  label: string;
  matches: (row: Row) => boolean;
}[] = [
  { value: "", label: "All findings", matches: () => true },
  { value: "yes", label: "Eligible", matches: ({ a }) => a?.eligible === true },
  { value: "no", label: "Not eligible", matches: ({ a }) => !a?.eligible },
  {
    value: "unresolved",
    label: "Unresolved",
    matches: ({ a }) => a?.attribution.attribution === "unresolved",
  },
];

function EvidenceTable({
  rows,
  opportunities,
  contributes,
  run,
  opportunitiesHref,
}: {
  rows: Row[];
  run: ResearchRunView;
  opportunitiesHref: string;
  opportunities: { title: string; basis: string; findingIds: string[] }[];
  /** Finding id -> label of the qualification dimension it actually sets. Eligible is not the same. */
  contributes: Map<string, string>;
}) {
  const [elig, setElig] = useState("");
  const [attr, setAttr] = useState("");
  const [fresh, setFresh] = useState("");
  const [ver, setVer] = useState("");
  const [dim, setDim] = useState("");
  const [typ, setTyp] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const advancedResults = useMemo(
    () =>
      rows.filter(({ f, a, fresh: fr, type }) => {
        if (attr && a?.attribution.attribution !== attr) return false;
        if (fresh && fr !== fresh) return false;
        if (ver === "verified" && a?.verification.outcome !== "verified") return false;
        if (ver === "unverified" && a?.verification.outcome === "verified") return false;
        if (dim && f.topic !== dim) return false;
        if (typ && type !== typ) return false;
        return true;
      }),
    [rows, attr, fresh, ver, dim, typ],
  );
  const selectedFilter = FINDING_FILTERS.find(({ value }) => value === elig);
  const shown = selectedFilter ? advancedResults.filter(selectedFilter.matches) : advancedResults;
  const current = rows.find((r) => r.f.id === open);
  return (
    <section
      className={`card ${styles.evidence}`}
      aria-labelledby="research-evidence"
      id="evidence"
    >
      <header className={styles.evidenceHead}>
        <div className={styles.evidenceTitle}>
          <h2 id="research-evidence">
            <Layers size={22} aria-hidden /> Evidence
          </h2>
          <p className="muted" aria-live="polite">
            {shown.length === rows.length
              ? `${rows.length} findings`
              : `${shown.length} of ${rows.length} findings`}
          </p>
          <RunInformation run={run} opportunitiesHref={opportunitiesHref} />
        </div>
        <div className={styles.toolbar}>
          <select
            className={styles.findingFilter}
            aria-label="All findings"
            value={elig}
            onChange={(e) => setElig(e.target.value)}
          >
            {FINDING_FILTERS.map(({ value, label, matches }) => (
              <option key={value} value={value}>
                {label} · {advancedResults.filter(matches).length}
              </option>
            ))}
          </select>
          <details className={styles.advanced}>
            <summary className={styles.iconControl} title="Advanced filters">
              <Filter size={16} aria-hidden />
              <span className="sr-only">Advanced filters</span>
            </summary>
            <div className={styles.filterPanel}>
              <Sel
                label="Attribution"
                value={attr}
                set={setAttr}
                options={Object.entries(ATTRIBUTION_LABEL)}
              />
              <Sel
                label="Verification"
                value={ver}
                set={setVer}
                options={[
                  ["verified", "Excerpt found"],
                  ["unverified", "Not verified"],
                ]}
              />
              <Sel
                label="Freshness"
                value={fresh}
                set={setFresh}
                options={[
                  ["current", "Last 12 months"],
                  ["older", "Older"],
                  ["undated", "Undated"],
                ]}
              />
              <Sel
                label="Dimension"
                value={dim}
                set={setDim}
                options={Object.entries(TOPIC_LABEL)}
              />
              <Sel
                label="Type"
                value={typ}
                set={setTyp}
                options={[
                  ["signal", "Buying signal"],
                  ["fact", "Fact"],
                  ["inference", "Inference"],
                  ["hypothesis", "Hypothesis"],
                ]}
              />
            </div>
          </details>
        </div>
      </header>
      {shown.length === 0 ? (
        <p className={`muted ${styles.noMatches}`}>No finding matches these filters.</p>
      ) : (
        <div className="ev-wrap">
          <table className="ev-table">
            <thead>
              <tr>
                <th scope="col">Finding</th>
                <th scope="col">Source</th>
                <th scope="col">Attribution</th>
                <th scope="col">Dimension</th>
                <th scope="col">Eligibility</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ f, a, type }) => (
                <tr
                  key={f.id}
                  id={`finding-${f.id}`}
                  className={`ev-row${open === f.id ? " on" : ""}`}
                  onClick={() => setOpen(f.id)}
                >
                  <td className="ev-cell-main">
                    <button type="button" className="ev-open" aria-haspopup="dialog">
                      <span className="ev-ic">
                        {a?.eligible ? (
                          <CheckCircle2 size={16} className="ic-ok" aria-label="Eligible" />
                        ) : (
                          <MinusCircle size={16} className="ic-no" aria-label="Not eligible" />
                        )}
                      </span>
                      <span className="ev-title">{f.statement}</span>
                    </button>
                  </td>
                  <td className="ev-src">
                    <span className="ev-host">
                      {f.sources[0] ? hostOf(f.sources[0].url) : "no source"}
                    </span>
                    <span className="ev-meta">
                      {f.evidenceDate ?? "undated"}
                      {type === "signal" && f.signal ? ` · ${SIGNAL_LABEL[f.signal]}` : ""}
                    </span>
                  </td>
                  <td>
                    {a ? (
                      <Badge tone={attrTone(a.attribution.attribution)}>
                        {SHORT_ATTR[a.attribution.attribution]}
                      </Badge>
                    ) : (
                      <Badge tone="warning">Not assessed</Badge>
                    )}
                  </td>
                  <td>
                    <Badge tone="neutral">{TOPIC_LABEL[f.topic]}</Badge>
                  </td>
                  <td>
                    {a?.eligible ? (
                      contributes.has(f.id) ? (
                        <Badge tone="success">Scoring fact</Badge>
                      ) : (
                        <Badge tone="success">Eligible, context</Badge>
                      )
                    ) : (
                      <Badge tone="neutral">
                        {f.kind === "fact" ? "Not eligible" : "Not scored"}
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Drawer open={current !== undefined} onClose={() => setOpen(null)} title="Evidence details">
        {current ? (
          <EvidenceDetail
            contributesTo={contributes.get(current.f.id) ?? null}
            row={current}
            related={opportunities.filter((o) => o.findingIds.includes(current.f.id))}
          />
        ) : null}
      </Drawer>
    </section>
  );
}

const SHORT_ATTR = {
  direct: "Direct target",
  participant: "Verified participant",
  parent_affiliate: "Parent / affiliated",
  context: "Industry / regulatory",
  unresolved: "Unresolved",
} as const;

/** Research output for one organization: one canonical list of findings, inspected in a drawer. */
export function ResearchPanel({
  runs,
  qualification,
  controls,
  opportunitiesHref,
}: {
  runs: ResearchRunView[];
  qualification: Qualification;
  controls?: ReactNode;
  /** Where the capability-matched opportunities (and research-generated ideas) live. */
  opportunitiesHref: string;
}) {
  const run = runs.find((r) => r.status === "completed" || r.status === "inconclusive") ?? runs[0];
  const result = run?.result ?? null;
  const assessments = run?.assessments ?? null;
  const runMs = run?.completedAt ?? Date.now();
  const rows: Row[] = (result?.findings ?? []).map((f) => {
    const fresh: Row["fresh"] =
      f.evidenceDate === null
        ? "undated"
        : runMs - dateMs(f.evidenceDate) <= 365 * 24 * 3600 * 1000
          ? "current"
          : "older";
    return {
      f,
      a: assessments?.[f.id],
      fresh,
      type: f.kind === "fact" && f.signal !== null ? "signal" : f.kind,
    };
  });
  const eligibleCount = rows.filter((r) => r.a?.eligible).length;
  const contributes = new Map<string, string>();
  for (const d of qualification.dimensions) {
    for (const e of d.evidence) {
      const prefix = `research:${run?.id}:`;
      if (run && e.dataset === "ai_research" && e.id?.startsWith(prefix))
        contributes.set(e.id.slice(prefix.length), d.label);
    }
  }
  const scoring = rows.filter((r) => contributes.has(r.f.id)).length;
  const dims = qualification.dimensions.filter(
    (d): d is ResearchDimension => d.key === "need" || d.key === "readiness" || d.key === "timing",
  );
  return (
    <div className={styles.research} id="research">
      {controls ? (
        <header className={styles.runHeader}>
          <div className={styles.runTitle}>
            <h2>
              <FlaskConical size={21} aria-hidden /> Research
            </h2>
            {run ? <RunBadges run={run} /> : null}
            {run && !result ? (
              <RunInformation run={run} opportunitiesHref={opportunitiesHref} />
            ) : null}
          </div>
          {controls}
        </header>
      ) : run && !result ? (
        <header className={styles.runHeader}>
          <RunBadges run={run} />
          <RunInformation run={run} opportunitiesHref={opportunitiesHref} />
        </header>
      ) : null}
      {run?.status === "failed" ? (
        <Notice tone="error" title="Research did not produce usable output">
          Reason: {run.error ?? "unknown"}. No findings were stored and the score is unchanged.
        </Notice>
      ) : null}
      {run?.status === "inconclusive" ? (
        <Notice tone="warning" title="Inconclusive">
          No source-backed finding passed validation. This run did not change the score.
        </Notice>
      ) : null}

      {result && run ? (
        <>
          <ResearchWidgets total={rows.length} eligible={eligibleCount} scoring={scoring} />
          <EvidenceTable
            rows={rows}
            opportunities={result.opportunities}
            contributes={contributes}
            run={run}
            opportunitiesHref={opportunitiesHref}
          />
        </>
      ) : (
        <section className={`card ${styles.panel} ${styles.empty}`}>
          <EmptyState
            icon={<FlaskConical size={22} aria-hidden />}
            title={run ? "No research results" : "No research yet"}
          >
            Research is explicit and bounded: one organization, at most 5 searches and 5 page
            fetches.
          </EmptyState>
        </section>
      )}

      <section
        className={`card ${styles.panel} ${styles.qualification}`}
        aria-labelledby="research-impact"
      >
        <div className={styles.impactHeader}>
          <h2 id="research-impact">
            <BarChart3 size={22} aria-hidden /> Qualification impact
          </h2>
          <div className={styles.impactTools}>
            <p className={`num ${styles.impactMetrics}`}>
              Fit {qualification.observedFit ?? "—"} · Evidence coverage {qualification.coverage}%
            </p>
            <details className={styles.impactDisclosure}>
              <summary className={styles.iconControl} title="Qualification methodology">
                <Info size={16} aria-hidden />
                <span className="sr-only">Qualification methodology</span>
              </summary>
              <section
                className={styles.infoPanel}
                aria-label="Scoring methodology"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll this information panel.
                tabIndex={0}
              >
                <h3>Scoring effects and evidence requirements</h3>
                <p>
                  Need, readiness and timing become established only from eligible evidence under
                  fixed policy rules. Unknown dimensions are excluded from observed fit. Weighted
                  coverage is {qualification.coverage}%; policy range{" "}
                  {qualification.lowerBound.toFixed(1)}–{qualification.upperBound.toFixed(1)}.
                </p>
                {qualification.observedFit === null ? (
                  <p>Observed fit is unavailable below the policy coverage threshold.</p>
                ) : null}
                <ul className="plain">
                  {dims.map((d) => (
                    <li key={d.key}>
                      <strong>{d.label}</strong> ·{" "}
                      {d.enabled
                        ? `policy weight ${d.weight}%.`
                        : "disabled in this workspace's strategy."}
                      <p>{d.tier === null ? (d.unknownReason ?? "Unknown.") : d.rationale}</p>
                      {d.notes.map((note) => (
                        <p key={note}>{note}</p>
                      ))}
                    </li>
                  ))}
                </ul>
                {result ? (
                  <>
                    <p>
                      <strong>Unknowns recorded in this run</strong>
                    </p>
                    {result.unknowns.length ? (
                      <ul className="plain">
                        {result.unknowns.map((u) => (
                          <li key={`${u.topic}-${u.note}`}>
                            <strong>{TOPIC_LABEL[u.topic]}:</strong> {u.note}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>None recorded.</p>
                    )}
                  </>
                ) : null}
              </section>
            </details>
          </div>
        </div>
        <ul className={styles.dimensions}>
          {dims.map((d) => {
            const Icon = DIMENSION_ICONS[d.key];
            return (
              <li key={d.key}>
                <Icon size={28} strokeWidth={1.75} aria-hidden />
                <div>
                  <strong>{d.label}</strong>
                  <span>{statusLabel(d)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function RunBadges({ run }: { run: ResearchRunView }) {
  return (
    <>
      <Badge
        tone={
          run.status === "completed" ? "success" : run.status === "failed" ? "error" : "warning"
        }
      >
        {STATUS_COPY[run.status]}
      </Badge>
      <Badge tone={run.mode === "live" ? "accent" : "neutral"}>
        {run.mode === "live" ? "Live run" : "Recorded live run"}
      </Badge>
    </>
  );
}

function RunInformation({
  run,
  opportunitiesHref,
}: {
  run: ResearchRunView;
  opportunitiesHref: string;
}) {
  return (
    <details className={styles.runInfo}>
      <summary className={styles.iconControl} title="Research run details">
        <Info size={16} aria-hidden />
        <span className="sr-only">Research run details</span>
      </summary>
      <section
        className={styles.infoPanel}
        aria-label="Research run information"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll this information panel.
        tabIndex={0}
      >
        <div className={styles.runTitle}>
          <RunBadges run={run} />
        </div>
        {run.mode === "recorded" ? (
          <p>Read-only replay of a real Anthropic API call with web search.</p>
        ) : null}
        {run.result?.summary ? (
          <>
            <h3>Original research summary</h3>
            <p>{run.result.summary}</p>
          </>
        ) : null}
        <ExecutionDetails run={run} />
        <h3>How eligibility works</h3>
        <p>
          A fact needs an excerpt found in the source and accepted attribution to this ACO or a
          CMS-listed participant. Only eligible facts used by policy contribute to a dimension.
          Select a finding to inspect its source, excerpt and checks.
        </p>
        <a className="link" href={opportunitiesHref}>
          View opportunities
        </a>
      </section>
    </details>
  );
}

function ExecutionDetails({ run }: { run: ResearchRunView }) {
  const { usage } = run;
  const displayCount = (value: number | undefined) =>
    value?.toLocaleString("en-US") ?? "Not recorded";
  return (
    <details className={styles.disclosure}>
      <summary>Execution details</summary>
      <dl className="facts">
        <dt>Model</dt>
        <dd className="mono">{run.model}</dd>
        <dt>Completed</dt>
        <dd>{run.completedAt === null ? "Not recorded" : formatTimestamp(run.completedAt)}</dd>
        <dt>Tool calls</dt>
        <dd className="num">
          {usage?.searches === undefined && usage?.fetches === undefined
            ? "Not recorded"
            : `${displayCount(usage?.searches)} searches · ${displayCount(usage?.fetches)} page fetches`}
        </dd>
        {usage?.inputTokens !== undefined || usage?.outputTokens !== undefined ? (
          <>
            <dt>Tokens</dt>
            <dd className="num">
              {displayCount(usage?.inputTokens)} in · {displayCount(usage?.outputTokens)} out
            </dd>
          </>
        ) : null}
        <dt>Cost</dt>
        <dd className="num">{usd(run.costMicros)}</dd>
      </dl>
    </details>
  );
}
