/** biome-ignore-all lint/a11y/noRedundantRoles: Explicit table roles preserve semantics when the mobile layout changes CSS display values. */
"use client";

import {
  ArrowRight,
  BarChart3,
  ChevronRight,
  ClipboardCheck,
  FileText,
  FlaskConical,
  HeartPulse,
  Info,
  Layers,
  Network,
  Stethoscope,
  Target,
} from "lucide-react";
import { Fragment, useId, useState } from "react";
import type { OpportunityCard } from "../../domain/opportunities/match";
import { opportunitiesFor, unmatchedCapabilities } from "../../domain/opportunities/match";
import { BEACON_REGISTRY } from "../../domain/opportunities/registry";
import type { Qualification } from "../../domain/qualification/types";
import { safeHttpUrl } from "../_lib/format";
import type { ResearchRunView } from "../_lib/view";
import styles from "./OpportunitiesPanel.module.css";
import { Badge } from "./ui";

const TONE = {
  supported: "success",
  indicative: "accent",
  context_only: "warning",
  hypothesis: "neutral",
} as const;

const SHORT_STRENGTH = {
  supported: "Evidence-backed",
  indicative: "Indicative",
  context_only: "Context only",
  hypothesis: "Hypothesis",
} as const;

/** Evidence, value, implementation and extra questions for one match, behind a disclosure. */
function MatchDetails({ c, researchHref }: { c: OpportunityCard; researchHref: string }) {
  return (
    <div className={styles.detailGrid}>
      <div>
        <h4>Evidence strength</h4>
        <p>{c.strengthLabel}</p>
        <h4>Confirmed from sources</h4>
        {c.evidence.length === 0 ? (
          <p className="muted">Nothing confirmed.</p>
        ) : (
          <ul className="plain">
            {c.evidence.map((e) => (
              <li key={`${e.kind}-${e.findingId ?? e.label}`}>
                {e.findingId ? (
                  <a href={`${researchHref}#finding-${encodeURIComponent(e.findingId)}`}>
                    {e.label}
                  </a>
                ) : (
                  e.label
                )}{" "}
                <span className="muted">
                  {e.kind === "cms"
                    ? "(CMS public data)"
                    : `(${e.eligible ? "eligible evidence" : "not scored"}; ${e.attribution})`}
                </span>
              </li>
            ))}
          </ul>
        )}
        <h4>Hypothetical (to test in discovery)</h4>
        <ul className="plain">
          {c.hypothetical.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </div>
      <div>
        <h4>Potential business value (qualitative)</h4>
        <p>{c.businessValue}</p>
        <h4>Implementation considerations</h4>
        <ul className="plain">
          {c.implementation.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        {c.discoveryQuestions.length > 1 ? (
          <>
            <h4>More discovery questions</h4>
            <ul className="plain">
              {c.discoveryQuestions.slice(1).map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </>
        ) : null}
        <h4>Remaining unknowns</h4>
        <ul className="plain">
          {c.unknowns.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const capabilityIcons = new Map([
  ["annual_wellness_visits", HeartPulse],
  ["quality_gap_closure", BarChart3],
  ["risk_adjustment_coding", ClipboardCheck],
  ["transition_of_care", ArrowRight],
  ["referral_management", Network],
  ["prior_authorization", ClipboardCheck],
  ["fax_filing", FileText],
  ["pre_charting", Stethoscope],
]);
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const concise = (text: string) => [...sentences.segment(text)][0]?.segment.trim() || text;

export function OpportunitiesPanel({
  qualification,
  participantCount,
  run,
  researchHref,
}: {
  qualification: Qualification;
  participantCount: number | null;
  run: ResearchRunView | null;
  researchHref: string;
}) {
  const detailsId = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const cards = opportunitiesFor(
    BEACON_REGISTRY,
    qualification,
    participantCount,
    run?.result ?? null,
    run?.assessments ?? null,
  );
  const unmatched = unmatchedCapabilities(BEACON_REGISTRY, cards);
  const lead = cards[0];
  const ideas = run?.result?.opportunities ?? [];
  const metrics = [
    { label: "Matched capabilities", value: cards.length, icon: Layers },
    {
      label: "Indicative matches",
      value: cards.filter((c) => c.strength === "indicative").length,
      icon: Target,
    },
    {
      label: "Contextual matches",
      value: cards.filter((c) => c.strength === "context_only").length,
      icon: BarChart3,
    },
    {
      label: "Strongest available match",
      value: lead?.capability ?? "No match",
      icon: Network,
      text: true,
    },
  ];
  const rows = [
    ...cards.map((card) => ({
      id: `capability-${card.capabilityId}`,
      title: card.capability,
      origin: "Capability match",
      icon: capabilityIcons.get(card.capabilityId) ?? Layers,
      strength: SHORT_STRENGTH[card.strength],
      tone: TONE[card.strength],
      rationale: card.businessValue,
      question: card.discoveryQuestions[0],
      strongest: card === lead,
      details: <MatchDetails c={card} researchHref={researchHref} />,
    })),
    ...ideas.map((idea) => ({
      id: `research-${idea.id}`,
      title: idea.title,
      origin: "Research-generated",
      icon: FlaskConical,
      strength: idea.basis === "supported_inference" ? "Cited inference" : "Hypothesis",
      tone: idea.basis === "supported_inference" ? ("neutral" as const) : ("warning" as const),
      rationale: idea.rationale,
      question: idea.discoveryQuestion,
      strongest: false,
      details: (
        <div className={styles.ideaDetails}>
          <h4>Research rationale</h4>
          <p>{idea.rationale}</p>
          {idea.findingIds.length > 0 ? (
            <>
              <h4>Related research findings</h4>
              <ul className="plain">
                {idea.findingIds.map((id) => (
                  <li key={id}>
                    <a href={`${researchHref}#finding-${encodeURIComponent(id)}`}>
                      {run?.result?.findings.find((f) => f.id === id)?.statement ?? id}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ),
    })),
  ];
  return (
    <div className={styles.opportunities}>
      <section className={styles.kpis} aria-label="Opportunity metrics">
        {metrics.map(({ label, value, icon: Icon, text }) => (
          <div className={`card ${styles.kpi}`} key={label}>
            <span className={styles.kpiMain}>
              <Icon size={32} strokeWidth={1.75} aria-hidden />
              <strong className={text ? styles.matchName : "num"}>{value}</strong>
            </span>
            <span className={styles.kpiLabel}>{label}</span>
          </div>
        ))}
      </section>

      <section className={`card ${styles.tableCard}`} aria-labelledby="opp-title">
        <header className={styles.tableHeading}>
          <div className={styles.headingTitle}>
            <h2 id="opp-title">Opportunities</h2>
            <button
              type="button"
              className={styles.registryButton}
              popoverTarget={`${detailsId}-registry`}
              aria-label="Capability registry sources"
              title="Capability registry sources"
            >
              <Info size={16} aria-hidden />
            </button>
            <section
              id={`${detailsId}-registry`}
              className={styles.sourceBody}
              popover="auto"
              aria-label="Capability registry sources"
            >
              <h3>Capability registry sources</h3>
              <ul className="plain">
                {BEACON_REGISTRY.sources.map((s) => {
                  const href = safeHttpUrl(s.url);
                  return (
                    <li key={s.url}>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                          {s.title}
                        </a>
                      ) : (
                        s.title
                      )}{" "}
                      <span className="muted">retrieved {s.retrievedAt}</span>
                    </li>
                  );
                })}
              </ul>
              <p>Registry: {BEACON_REGISTRY.version}.</p>
              <p>Stated customer: {BEACON_REGISTRY.statedCustomer}</p>
              <p>Not claimed: {BEACON_REGISTRY.notClaimed.join("; ")}.</p>
            </section>
          </div>
          <p>
            Capability matches and research ideas for discovery. Customer needs remain unconfirmed.
          </p>
        </header>
        {rows.length ? (
          <table className={styles.table} role="table" aria-labelledby="opp-title">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  Opportunity
                </th>
                <th scope="col" role="columnheader">
                  Evidence strength
                </th>
                <th scope="col" role="columnheader">
                  Why it matters
                </th>
                <th scope="col" role="columnheader">
                  Customer discovery question
                </th>
                <th scope="col" role="columnheader">
                  Details
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map((row, index) => {
                const Icon = row.icon;
                const expanded = open.has(row.id);
                const panelId = `${detailsId}-${index}`;
                return (
                  <Fragment key={row.id}>
                    <tr role="row" className={styles.row} data-strongest={row.strongest}>
                      <th scope="row" role="rowheader" className={styles.opportunityCell}>
                        <span className={styles.opportunityName}>
                          <Icon size={26} strokeWidth={1.75} aria-hidden />
                          <span>
                            <strong>{row.title}</strong>
                            <small>{row.origin}</small>
                          </span>
                        </span>
                      </th>
                      <td role="cell" className={styles.strengthCell}>
                        <Badge tone={row.tone}>{row.strength}</Badge>
                      </td>
                      <td role="cell" className={styles.rationaleCell}>
                        <span aria-hidden className={styles.mobileLabel}>
                          Why it matters
                        </span>
                        {concise(row.rationale)}
                      </td>
                      <td role="cell" className={styles.questionCell}>
                        <span aria-hidden className={styles.mobileLabel}>
                          Customer discovery question
                        </span>
                        {row.question ?? "—"}
                      </td>
                      <td role="cell" className={styles.chevronCell}>
                        <button
                          type="button"
                          className={styles.chevronButton}
                          aria-label={`Details for ${row.title}`}
                          aria-expanded={expanded}
                          aria-controls={panelId}
                          onClick={() =>
                            setOpen((current) => {
                              const next = new Set(current);
                              if (next.has(row.id)) next.delete(row.id);
                              else next.add(row.id);
                              return next;
                            })
                          }
                        >
                          <ChevronRight size={17} aria-hidden />
                        </button>
                      </td>
                    </tr>
                    <tr role="row" id={panelId} className={styles.detailRow} hidden={!expanded}>
                      <td role="cell" colSpan={5}>
                        {expanded ? row.details : null}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className={styles.empty}>
            No capability matches or research opportunities are available for this account.
          </p>
        )}
        <details className={styles.unmatched}>
          <summary>
            <span>Unmatched capabilities ({unmatched.length})</span>
            <ChevronRight size={17} aria-hidden />
          </summary>
          <p>
            {unmatched.length
              ? `No evidence found for: ${unmatched.join(", ")}.`
              : "All registry capabilities have a match."}
          </p>
        </details>
      </section>
    </div>
  );
}
