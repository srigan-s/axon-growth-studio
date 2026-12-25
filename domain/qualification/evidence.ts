import type { FindingTopic, ResearchEvidence, SignalType } from "../research/types";
import type { DimensionStatus } from "./types";

/**
 * Research evidence to dimension status (M4.1, D48, D51; mapping version signals-v4, see config.ts).
 *
 * This is the only mapping from research signals to qualification dimensions; it extends the existing
 * SIGNAL_TYPES vocabulary rather than creating a second registry. Only ELIGIBLE facts arrive here
 * (a fact, medium or high confidence, about the ACO or a CMS-listed participant, excerpt verified).
 * Direct attribution alone never makes a status Strong: the fact's signal must also satisfy the
 * dimension's Strong criterion. A fact that meets neither criterion leaves the dimension Unknown.
 * Not met is unreachable from public research: absence of evidence is Unknown, never Not met.
 */
export type ResearchDimension = "need" | "readiness" | "timing" | "financial";
type Fact = ResearchEvidence["facts"][number];

type Rule = {
  topic: FindingTopic;
  /** Strong needs direct attribution AND one of these signals. */
  strong: readonly SignalType[];
  /** Moderate: any of these signals with direct or participant attribution (when not Strong). */
  moderate: readonly SignalType[];
  /** The evidence date must fall within 12 months of the EVALUATION date (M4.5), not the research run. */
  recent: boolean;
};

export const RESEARCH_RULES: Record<ResearchDimension, Rule> = {
  // Strong: an explicit operational burden (staffing or capacity, quality or reporting pressure) stated
  // about the ACO itself. Moderate: the same burden stated for a participant, or a contract or risk change.
  need: {
    topic: "need",
    strong: ["workforce_or_capacity", "quality_performance_pressure"],
    moderate: ["workforce_or_capacity", "quality_performance_pressure", "risk_or_contract_change"],
    recent: false,
  },
  // Strong: documented technology adoption or operational automation. Moderate: a documented
  // modernization initiative, or technology adoption by a participant.
  readiness: {
    topic: "readiness",
    strong: ["technology_initiative"],
    moderate: ["technology_initiative", "new_initiative"],
    recent: false,
  },
  // Strong: a recent event directly relevant to adoption (technology adoption or a new initiative).
  // Moderate: a recent organizational event that only indirectly bears on adoption.
  timing: {
    topic: "timing",
    strong: ["technology_initiative", "new_initiative"],
    moderate: [
      "technology_initiative",
      "new_initiative",
      "leadership_change",
      "expansion_or_merger",
      "risk_or_contract_change",
      "workforce_or_capacity",
      "quality_performance_pressure",
    ],
    recent: true,
  },
  // Strong: the organization's own dated budget, capital commitment or investment (direct, recent).
  // There is no Moderate research state: Moderate financial evidence is CMS earned savings only.
  financial: {
    topic: "financial",
    strong: ["funding_or_investment"],
    moderate: [],
    recent: true,
  },
};

/** Signals whose meaning for Need is an explicit operational burden (see evidenceNature in research/types). */
const NEED_BURDEN_SIGNALS: readonly SignalType[] = [
  "workforce_or_capacity",
  "quality_performance_pressure",
];

const MONTHS_12_MS = 365 * 24 * 3600 * 1000;

/** M4.5: the evaluation date is a day (YYYY-MM-DD, UTC); null when malformed. */
export function evaluationMs(asOf: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return null;
  const t = Date.parse(asOf);
  return Number.isFinite(t) ? t : null;
}

/** The evaluation date for an instant. Pure: callers pass the clock reading. */
export const evaluationDateOf = (nowMs: number): string =>
  new Date(nowMs).toISOString().slice(0, 10);

/** M4.3: a verified, relevant job posting dated within this many days is Moderate operational need, never Strong. */
export const ADMIN_HIRING_MAX_AGE_DAYS = 60;
const DAY_MS = 24 * 3600 * 1000;

/**
 * Administrative operations roles that bear on front-office, scheduling and referral workflow. The
 * statement must name one; clinical roles, executives and unrelated positions never qualify. This is a
 * deterministic check on the verified fact text, not a model judgement.
 */
const ADMIN_ROLE =
  /\b(receptionists?|front[- ]desk|medical (administrative|office) assistants?|administrative assistants?|referral (coordinators?|specialists?|representatives?)|(patient )?(scheduler|scheduling)s?|patient (access|registration|service) (representatives?|coordinators?|specialists?|associates?)|care coordination (support|assistants?|coordinators?)|prior[- ]authori[sz]ation (specialists?|coordinators?|representatives?)|patient outreach (coordinators?|specialists?|representatives?)|medical records? (clerks?|specialists?|technicians?)|medical secretar(y|ies)|unit clerks?)\b/i;
/** A posting the source itself says is no longer open is history, not a current signal. */
const POSTING_CLOSED =
  /\b(expired|closed|no longer (accepting|available|open)|filled|withdrawn)\b/i;

export const isAdministrativeRole = (statement: string): boolean => ADMIN_ROLE.test(statement);

/** Day-precise posting date within the window and not in the future. Month or year dates are too coarse. */
function postingIsCurrent(f: Fact, asOfMs: number): boolean {
  if (f.evidenceDate === null || !/^\d{4}-\d{2}-\d{2}$/.test(f.evidenceDate)) return false;
  const t = Date.parse(f.evidenceDate);
  if (!Number.isFinite(t)) return false;
  // Whole calendar days (UTC): the posting date has no time of day, the run does.
  const ageDays = Math.floor(asOfMs / DAY_MS) - Math.floor(t / DAY_MS);
  return ageDays >= -1 && ageDays <= ADMIN_HIRING_MAX_AGE_DAYS;
}
/** Start of the period an evidenceDate covers, as epoch ms (YYYY and YYYY-MM resolve to the period start). */
const dateMs = (d: string): number =>
  Date.parse(d.length === 4 ? `${d}-01-01` : d.length === 7 ? `${d}-01` : d);

const isRecent = (f: Fact, asOfMs: number): boolean => {
  if (f.evidenceDate === null) return false;
  const t = dateMs(f.evidenceDate);
  return Number.isFinite(t) && asOfMs - t <= MONTHS_12_MS;
};

export function classifyFact(
  dimension: ResearchDimension,
  fact: Fact,
  asOfMs: number,
): DimensionStatus | null {
  const rule = RESEARCH_RULES[dimension];
  if (fact.topic !== rule.topic) return null;
  // Administrative hiring (need only): Moderate when the posting is current, relevant and open;
  // otherwise it is context. It is never Strong and never reaches another dimension.
  if (fact.signal === "administrative_hiring") {
    if (dimension !== "need") return null;
    if (fact.attribution !== "direct" && fact.attribution !== "participant") return null;
    return postingIsCurrent(fact, asOfMs) &&
      isAdministrativeRole(fact.statement) &&
      !POSTING_CLOSED.test(fact.statement)
      ? "moderate"
      : null;
  }
  if (rule.recent && !isRecent(fact, asOfMs)) return null;
  // Attribution must be present; a fact without it is never read under the stronger semantics.
  const direct = fact.attribution === "direct";
  const participant = fact.attribution === "participant";
  if (!direct && !participant) return null;
  const signal = fact.signal;
  if (signal === null) return null;
  // Need means a documented burden. A reported measure or performance gap alone is not one, so a
  // burden-signal fact whose own label says the source does not document a burden never counts. The
  // label can only demote: facts stored before it existed (undefined) keep their original treatment.
  if (
    dimension === "need" &&
    NEED_BURDEN_SIGNALS.includes(signal) &&
    fact.evidenceNature !== undefined &&
    fact.evidenceNature !== "documented_need"
  ) {
    return null;
  }
  if (direct && rule.strong.includes(signal)) return "strong";
  if (rule.moderate.includes(signal)) return "moderate";
  return null;
}

export type ResearchClassification = {
  status: DimensionStatus | null;
  /** Facts that support the resulting status (Strong facts when Strong, else the Moderate ones). */
  facts: Fact[];
  considered: number;
  /** Facts that met a criterion when the research ran but have aged out by the evaluation date. */
  aged: number;
};

/** Best status over the eligible facts; Strong outranks Moderate. No fact meeting a criterion = null. */
export function classifyResearch(
  dimension: ResearchDimension,
  research: ResearchEvidence | null | undefined,
  asOf: string,
): ResearchClassification {
  if (!research) return { status: null, facts: [], considered: 0, aged: 0 };
  const asOfMs = evaluationMs(asOf);
  if (asOfMs === null) throw new Error(`Invalid evaluation date: ${asOf}`);
  const runMs = Date.parse(research.completedAt);
  const topicFacts = research.facts.filter((f) => f.topic === RESEARCH_RULES[dimension].topic);
  const strong: Fact[] = [];
  const moderate: Fact[] = [];
  let aged = 0;
  for (const f of topicFacts) {
    const c = classifyFact(dimension, f, asOfMs);
    if (c === "strong") strong.push(f);
    else if (c === "moderate") moderate.push(f);
    else if (classifyFact(dimension, f, runMs) !== null) aged += 1;
  }
  if (strong.length > 0) {
    return { status: "strong", facts: strong, considered: topicFacts.length, aged };
  }
  if (moderate.length > 0) {
    return { status: "moderate", facts: moderate, considered: topicFacts.length, aged };
  }
  return { status: null, facts: [], considered: topicFacts.length, aged };
}
