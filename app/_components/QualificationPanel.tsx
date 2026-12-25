import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Coins,
  HeartPulse,
  Info,
  Settings,
  Target,
  Users,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { MVP_ASSUMPTIONS } from "../../domain/qualification/policy";
import { statusLabel } from "../../domain/qualification/status";
import type { EvidenceRef, Qualification } from "../../domain/qualification/types";
import { formatInt, formatUsdCompact, safeHttpUrl } from "../_lib/format";
import type { CitationView, DetailView, ResearchRunView } from "../_lib/view";
import { Meter, ScoreRing } from "./kit";
import styles from "./OrgOverview.module.css";
import { ParticipantList } from "./ParticipantList";
import { Badge } from "./ui";

const DATASET_SHORT: Record<string, string> = {
  mssp_roster: "Roster",
  mssp_py2024_results: "Results",
  mssp_participants: "Participants",
  ai_research: "Research",
};

/** Stable unique identity of one piece of evidence; never reuses dataset+column alone. */
export const evidenceKey = (e: EvidenceRef): string =>
  e.id ?? `${e.dataset}|${e.period}|${e.column}|${e.display}`;

function Cite({ e }: { e: EvidenceRef }) {
  const text = `${DATASET_SHORT[e.dataset] ?? e.dataset} ${e.period} · ${e.column}: ${e.display}`;
  const href = e.url ? safeHttpUrl(e.url) : null;
  return (
    <span className="cite" title={`${e.dataset} · ${e.column}`}>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {text}
        </a>
      ) : (
        text
      )}
    </span>
  );
}

const gapIcons = {
  need: ClipboardList,
  financial: Coins,
  vbc: HeartPulse,
  readiness: Settings,
  scale: Users,
  timing: CalendarDays,
};
const coverageSegments = [12, 17, 22, 27, 32, 37, 42];

export function QualificationSummary({ q }: { q: Qualification }) {
  const tone = q.disposition.key === "historical_only" ? "warning" : "accent";
  return (
    <section aria-label="Qualification summary">
      <dl className={styles.summaryMetrics}>
        <div className={styles.fit}>
          <dt>Observed fit</dt>
          <dd>
            <ScoreRing value={q.observedFit} size={96} />
            <span>{q.observedFit === null ? "Coverage below 30%" : "Known evidence only"}</span>
          </dd>
        </div>
        <div>
          <dt>Evidence coverage</dt>
          <dd>
            <div className={styles.coverageVisual}>
              <span className={styles.coverageSegments} aria-hidden="true">
                {coverageSegments.map((height, index) => (
                  <span key={height} style={{ height }}>
                    <span
                      style={{
                        height: `${Math.min(100, Math.max(0, q.coverage * coverageSegments.length - index * 100))}%`,
                      }}
                    />
                  </span>
                ))}
              </span>
              <strong className="num">{q.coverage}%</strong>
            </div>
            <span className={styles.coverageNote}>Weighted policy coverage</span>
          </dd>
        </div>
        <div className={styles.statusMetric}>
          <dt>Qualification status</dt>
          <dd className={styles.statusValue}>
            <ClipboardCheck size={36} strokeWidth={1.75} aria-hidden />
            <Badge tone={tone}>{q.disposition.label}</Badge>
          </dd>
        </div>
      </dl>
    </section>
  );
}

function ScoredDimensions({ dimensions }: { dimensions: Qualification["dimensions"] }) {
  return (
    <ul className={styles.dimensionList}>
      {dimensions.map((d) => (
        <li key={d.key} className={`dim ${styles.dimension}`}>
          <details>
            <summary className={styles.dimensionRow}>
              <strong>{d.label}</strong>
              <Meter value={d.tier} label={d.label} tone="accent" />
              <span className={styles.dimensionScore}>
                <span className="num">
                  {statusLabel(d)} · {d.tier}
                </span>
                <ChevronDown size={14} className={styles.chevron} aria-hidden />
              </span>
            </summary>
            <DimensionEvidence dimension={d} />
          </details>
        </li>
      ))}
    </ul>
  );
}

function DimensionEvidence({ dimension: d }: { dimension: Qualification["dimensions"][number] }) {
  return (
    <div className={styles.dimensionExplanation}>
      <p>{d.rationale}</p>
      {d.evidence.length > 0 ? (
        <div className="cites">
          {d.evidence.map((e) => (
            <Cite key={evidenceKey(e)} e={e} />
          ))}
        </div>
      ) : null}
      {d.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </div>
  );
}

export function DimensionBars({ q }: { q: Qualification }) {
  const known = q.dimensions.filter((d) => d.key !== "readiness" && d.tier !== null);
  return known.length > 0 ? (
    <ScoredDimensions dimensions={known} />
  ) : (
    <p className="muted">No scored dimensions to show here.</p>
  );
}

export function RemainingEvidenceGaps({ q }: { q: Qualification }) {
  const dimensions = q.dimensions.filter((d) => d.tier === null || d.key === "readiness");
  return (
    <div className={`dims-unknown ${styles.gaps}`}>
      <ul className={styles.gapList}>
        {dimensions.map((d) => {
          const Icon = gapIcons[d.key];
          return (
            <li key={d.key} className={styles.gapTile}>
              <Icon size={36} strokeWidth={1.75} aria-hidden />
              <div>
                <strong>{d.label}</strong>
                <span>{statusLabel(d)}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AccountContext({
  q,
  actions,
}: {
  q: Qualification;
  /** Page actions, shown on the same line as the heading. */
  actions?: ReactNode;
}) {
  const { indicators } = q;
  const fin = indicators.financial;
  const savings =
    fin.capacity === "earned_payments" && fin.earnSaveLoss !== null
      ? formatUsdCompact(fin.earnSaveLoss)
      : fin.capacity === "no_positive_result"
        ? "None earned"
        : "Unknown";
  return (
    <section className={styles.context} aria-labelledby="ctx-h">
      <div className="ctx-head">
        <h2 id="ctx-h">Account context</h2>
        {actions}
      </div>
      <ul className={styles.contextGrid}>
        <li className={styles.contextCard}>
          <span className={styles.contextMain}>
            <Users size={30} strokeWidth={1.75} aria-hidden />
            <strong className="num">
              {indicators.scale.nAb === null ? "Unknown" : formatInt(indicators.scale.nAb)}
            </strong>
          </span>
          <span className={styles.contextLabel}>
            Assigned beneficiaries <small>{indicators.scale.period ?? "PY2024"}</small>
          </span>
        </li>
        <li className={styles.contextCard}>
          <span className={styles.contextMain}>
            <Coins size={30} strokeWidth={1.75} aria-hidden />
            <strong className="num">{savings}</strong>
          </span>
          <span className={styles.contextLabel}>
            Historical shared savings <small>PY2024</small>
          </span>
          <details className={styles.info}>
            <summary title="Shared savings and budget limitations">
              <Info size={16} aria-hidden />
              <span className="sr-only">Shared savings and budget limitations</span>
            </summary>
            <p>
              {fin.capacity === "no_py2024_record" ? "There is no PY2024 result record. " : null}
              Historical shared savings indicate past financial capacity. Procurement budget is
              unknown. See the financial capacity dimension for the scoring basis and source fields.
            </p>
          </details>
        </li>
        <li className={styles.contextCard}>
          <span className={styles.contextMain}>
            <HeartPulse size={30} strokeWidth={1.75} aria-hidden />
            <strong>{indicators.vbc.baselineMssp ? "MSSP participant" : "Not on roster"}</strong>
          </span>
          <span className={styles.contextLabel}>
            Value-based care <small>2026 roster</small>
          </span>
        </li>
      </ul>
    </section>
  );
}

export function StrategicOpportunity({
  q,
  run,
  nextStep,
  opportunitiesHref,
  outreachHref,
}: {
  q: Qualification;
  run: ResearchRunView | null;
  nextStep: string;
  opportunitiesHref: string;
  outreachHref: string;
}) {
  const facts =
    run?.status === "completed"
      ? (run.result?.findings ?? [])
          .filter((f) => f.kind === "fact" && run.assessments?.[f.id]?.eligible)
          .slice(0, 1)
      : [];
  const differentiators = q.indicators.vbc.differentiators;
  return (
    <section className={`card ${styles.strategy}`} aria-labelledby="strat-title">
      <h2 id="strat-title">
        <Target size={22} aria-hidden /> Strategic opportunity
      </h2>
      <div className={`${styles.strategyPanel} ${styles.established}`}>
        <CheckCircle2 className={styles.panelIcon} size={22} aria-hidden />
        <div className={styles.panelBody}>
          <h3>Established evidence</h3>
          {facts.length > 0 || differentiators.length > 0 ? (
            <ul className={styles.findings}>
              {facts.map((fact) => (
                <li key={fact.id}>{fact.statement}</li>
              ))}
              {differentiators.map((signal) => (
                <li key={signal.label}>
                  {signal.label === "Two-sided risk model" ? (
                    <details className={styles.riskExplanation}>
                      <summary>
                        See more<span className="sr-only"> about the Medicare payment model</span>
                      </summary>
                      <p>
                        <strong>Medicare payment model (PY2024) · {signal.label}</strong>
                      </p>
                      <p>
                        The ACO can share in savings below its spending benchmark and may owe a
                        share of losses when spending exceeds it.
                      </p>
                    </details>
                  ) : (
                    signal.label
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No eligible organization-specific findings are available yet.</p>
          )}
        </div>
      </div>
      <div className={`${styles.strategyPanel} ${styles.actionPanel}`}>
        <div className={styles.panelBody}>
          <div className={styles.panelHeading}>
            <h3>Potential opportunity</h3>
            {q.hypotheses.length > 0 ? <Badge tone="warning">Hypothesis</Badge> : null}
          </div>
          {q.hypotheses.length > 0 ? (
            <ul className={styles.opportunityList}>
              {q.hypotheses.map((h) => (
                <li key={h.id}>
                  <h4>{h.title}</h4>
                  {h.id !== "participant-coordination" ? (
                    <p>
                      {h.discoveryQuestion
                        .split(/(?<=[.!?])\s+/)
                        .find((part) => part.endsWith("?")) ?? h.discoveryQuestion}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No qualification-based hypothesis is recorded.</p>
          )}
        </div>
        <Link className={styles.panelLink} href={opportunitiesHref} aria-label="Open Opportunities">
          <ArrowRight size={18} aria-hidden />
        </Link>
      </div>
      <div className={`${styles.strategyPanel} ${styles.actionPanel}`}>
        <div className={styles.panelBody}>
          <h3>Recommended next step</h3>
          <p>{nextStep}</p>
        </div>
        <Link className={styles.panelLink} href={outreachHref} aria-label="Open Outreach">
          <ArrowRight size={18} aria-hidden />
        </Link>
      </div>
    </section>
  );
}

/** Technical detail kept out of the main reading path: weights, ranges, basis and funding context. */
export function MethodologyPanel({ q, detail }: { q: Qualification; detail: DetailView }) {
  const { indicators } = q;
  const unknown = q.dimensions.filter((d) => d.enabled && d.tier === null);
  const readiness = q.dimensions.find((d) => d.key === "readiness" && d.tier !== null);
  const yn = (v: boolean | null) => (v === null ? "Unknown" : v ? "Yes" : "No");
  return (
    <>
      <p className="muted">
        Disposition: {q.disposition.label}. {q.disposition.reason}
      </p>
      <p className="muted">
        Observed fit = Σ(weight × score) ÷ Σ(known weights), where Strong = 100, Moderate = 50 and
        Not met = 0. Unknown and Disabled dimensions are excluded and never counted as zero.
        Coverage = Σ(known weights) = {q.coverage}%. Policy range {q.lowerBound.toFixed(0)}–
        {q.upperBound.toFixed(0)} if the unknowns resolve low or high. Policy{" "}
        <span className="mono">{q.policyVersion}</span>.
      </p>
      <table className="kv meth-dims">
        <caption className="sr-only">Dimension weights and tiers</caption>
        <thead>
          <tr>
            <th scope="col">Dimension</th>
            <th scope="col">Weight</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {q.dimensions.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.label}</th>
              <td className="num">{d.enabled ? d.weight : `Off (${d.configuredWeight} kept)`}</td>
              <td>{statusLabel(d)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {readiness ? (
        <>
          <h3>Implementation readiness evidence</h3>
          <DimensionEvidence dimension={readiness} />
        </>
      ) : null}
      {unknown.length > 0 ? (
        <>
          <h3>Unknown dimensions</h3>
          <ul className="plain">
            {unknown.map((d) => (
              <li key={d.key}>
                <strong>{d.label}:</strong> {d.unknownReason ?? "Unknown."}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <dl className="facts">
        <dt>AIP (2026 roster)</dt>
        <dd>{yn(indicators.funding.rosterAip)}</dd>
        <dt>AIP (PY2024)</dt>
        <dd>{yn(indicators.funding.py2024Aip)}</dd>
        <dt>PSS (2026 roster)</dt>
        <dd>{yn(indicators.funding.pss)}</dd>
        <dt>Participant records</dt>
        <dd>{detail.participants.count ?? "Unknown"}</dd>
      </dl>
      {indicators.funding.aipIndicatorsDiffer ? (
        <p className="note">AIP indicators differ across sources; both are preserved.</p>
      ) : null}
      <p className="note muted">
        AIP and PSS are funding context only; they are not budget evidence.
      </p>
    </>
  );
}

export function ParticipantsPanel({ detail }: { detail: DetailView }) {
  return detail.participants.count === null ? (
    <p className="muted">No participant list is imported for this organization.</p>
  ) : (
    <>
      <p>
        {formatInt(detail.participants.count)} participant legal-name records (2026). These are
        legal business names, not verified practices or sites.
      </p>
      <ParticipantList
        names={detail.participants.names}
        truncated={detail.participants.truncated}
      />
    </>
  );
}

export function CitationsCard({
  citations,
  policyVersion,
  hypotheses,
}: {
  citations: CitationView[];
  policyVersion: string;
  hypotheses: Qualification["hypotheses"];
}) {
  return (
    <div>
      <ul className="plain">
        {citations.map((c) => (
          <li key={c.dataset}>
            <strong>{c.label}</strong> · {c.period}
            <div className="muted note">
              {c.present ? (
                <>
                  {c.provenanceKind === "original" ? "Original CMS file" : "Sanitized fixture"} ·
                  parser {c.parserVersion}
                  <br />
                  row {c.rowHash ? `${c.rowHash.slice(0, 12)}…` : "—"} · file{" "}
                  {c.inputSha256 ? `${c.inputSha256.slice(0, 12)}…` : "—"}
                </>
              ) : (
                "No record for this organization (unknown, not zero)."
              )}
            </div>
          </li>
        ))}
      </ul>
      {hypotheses.length > 0 ? (
        <>
          <h3>Opportunity hypothesis sources</h3>
          <ul className="plain">
            {hypotheses.map((h) => (
              <li key={h.id}>
                <strong>{h.title}</strong>
                <p>{h.discoveryQuestion}</p>
                <div className="cites">
                  {h.basis.map((e) => (
                    <Cite key={evidenceKey(e)} e={e} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <details className="assume">
        <summary>Method and MVP assumptions ({policyVersion})</summary>
        <ul>
          {MVP_ASSUMPTIONS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
