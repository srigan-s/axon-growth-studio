import type { ResearchEvidence } from "../research/types";
import type { Cell } from "../values";
import { type ActiveStrategy, DEFAULT_ACTIVE_STRATEGY, effectiveWeights } from "./config";
import { classifyResearch, RESEARCH_RULES, type ResearchDimension } from "./evidence";
import { formatInt, formatUsdCompact } from "./format";
import { buildHypotheses } from "./hypotheses";
import {
  DIMENSION_LABELS,
  DIMENSION_ORDER,
  MIN_COVERAGE_FOR_OBSERVED_FIT,
  PRIORITY_FIT_MIN,
  QUALIFIED_COVERAGE_MIN,
  SCALE_MODERATE_MIN,
  SCALE_STRONG_MIN,
  STATUS_SCORE,
} from "./policy";
import type {
  DimensionKey,
  DimensionResult,
  DimensionStatus,
  Disposition,
  EvidenceRef,
  Indicators,
  Qualification,
  QualificationInput,
  Tier,
  WhyItem,
} from "./types";

const PY = "PY2024";
const py2024Ref = (column: string, display: string): EvidenceRef => ({
  dataset: "mssp_py2024_results",
  period: PY,
  column,
  display,
});
const rosterRef = (column: string, display: string): EvidenceRef => ({
  dataset: "mssp_roster",
  period: "2026",
  column,
  display,
});

const numberOf = (cell: Cell | undefined): number | null =>
  cell?.state === "present" && typeof cell.value === "number" ? cell.value : null;
const boolOf = (cell: Cell | undefined): boolean | null =>
  cell?.state === "present" && typeof cell.value === "boolean" ? cell.value : null;
const stringOf = (cell: Cell | undefined): string | null =>
  cell?.state === "present" && typeof cell.value === "string" ? cell.value : null;

/** Why a cell is not usable, in words that never imply a zero. */
function unavailableReason(cell: Cell | undefined, what: string): string {
  switch (cell?.state) {
    case "suppressed":
      return `${what} is suppressed by CMS for ${PY}.`;
    case "not_applicable":
      return `${what} is not applicable for ${PY}.`;
    case "invalid":
      return `${what} is invalid in ${PY}.`;
    default:
      return `${what} is not provided in ${PY}.`;
  }
}

const NO_PY2024 =
  "No PY2024 result record for this organization; absence is not interpreted as zero.";

type Fields = Partial<
  Pick<DimensionResult, "rationale" | "unknownReason" | "evidence" | "notes"> & {
    status: DimensionStatus;
  }
>;

/** Builds a dimension result. Disabled dimensions are neither scored nor counted, and are not Unknown. */
function dimension(key: DimensionKey, strategy: ActiveStrategy, fields: Fields): DimensionResult {
  const setting = strategy.settings[key];
  const enabled = setting.enabled;
  const status = enabled ? (fields.status ?? null) : null;
  return {
    key,
    label: DIMENSION_LABELS[key],
    weight: effectiveWeights(strategy.settings)[key],
    configuredWeight: setting.weight,
    enabled,
    status,
    tier: status === null ? null : (STATUS_SCORE[status] as Tier),
    rationale: enabled ? (fields.rationale ?? "") : "",
    unknownReason: enabled
      ? (fields.unknownReason ?? null)
      : "Turned off in this workspace's qualification strategy; it contributes to neither fit nor coverage.",
    evidence: enabled ? (fields.evidence ?? []) : [],
    notes: fields.notes ?? [],
  };
}

function scoreFinancial(
  input: QualificationInput,
  strategy: ActiveStrategy,
): { result: DimensionResult; indicators: Indicators["financial"] } {
  const notes = [
    "CMS earned savings is capacity evidence and is never read as a software purchasing budget.",
    "AIP and PSS participation is funding context only and creates no financial status.",
  ];
  const earn = input.py2024?.get("EarnSaveLoss");
  const value = numberOf(earn);
  let indicators: Indicators["financial"];
  let cms: Fields;
  if (!input.py2024) {
    indicators = { capacity: "no_py2024_record", earnSaveLoss: null, procurementBudget: "unknown" };
    cms = { unknownReason: NO_PY2024 };
  } else if (value === null) {
    indicators = { capacity: "unavailable", earnSaveLoss: null, procurementBudget: "unknown" };
    cms = {
      unknownReason: unavailableReason(earn, "Earned shared savings / owed losses (EarnSaveLoss)"),
    };
  } else if (value > 0) {
    indicators = { capacity: "earned_payments", earnSaveLoss: value, procurementBudget: "unknown" };
    cms = {
      status: "moderate",
      rationale: `Earned ${formatUsdCompact(value)} in shared-savings payments in ${PY} (historical earned payments).`,
      evidence: [py2024Ref("EarnSaveLoss", formatUsdCompact(value))],
    };
  } else {
    indicators = {
      capacity: "no_positive_result",
      earnSaveLoss: value,
      procurementBudget: "unknown",
    };
    cms = {
      status: "not_met",
      rationale:
        value === 0
          ? `${PY} earned shared savings was $0, and no stronger financial evidence exists.`
          : `${PY} result was ${formatUsdCompact(value)} (shared losses owed), and no stronger financial evidence exists. It is scored only as financial capacity, never as operational need.`,
      evidence: [py2024Ref("EarnSaveLoss", formatUsdCompact(value))],
    };
  }
  // Precedence: direct, recent, verified research evidence of the organization's own budget, capital
  // commitment or investment is Strong and outranks every CMS-derived state.
  const research = classifyResearch("financial", input.research, input.asOf);
  if (research.status === "strong") {
    return {
      result: dimension("financial", strategy, {
        status: "strong",
        rationale: `Direct, dated, verified evidence of the organization's own budget, capital commitment or investment (${research.facts.length} fact${research.facts.length === 1 ? "" : "s"}, public research ${input.research?.completedAt.slice(0, 10)}).`,
        evidence: researchRefs("financial", input.research, research.facts),
        notes: [
          ...notes,
          ...(cms.status
            ? [`CMS context retained: ${cms.rationale ?? ""} Research evidence takes precedence.`]
            : []),
        ],
      }),
      indicators,
    };
  }
  return { result: dimension("financial", strategy, { ...cms, notes }), indicators };
}

/**
 * Value-based care alignment. Deterministic precedence between the 2026 roster and PY2024 results:
 * (1) not on the active roster = Unknown; (2) a 2026 Enhanced track is two-sided risk (CMS definition)
 * and is Strong even if PY2024 differs, because it is the current period; (3) otherwise the PY2024
 * risk model decides (Two-Sided = Strong, One-Sided = Moderate); (4) a Basic or unknown track with
 * no PY2024 risk model is Unknown. Not met needs confirmed absence of participation, which an active
 * roster organization cannot have, so it is unreachable here.
 */
function scoreVbc(
  input: QualificationInput,
  strategy: ActiveStrategy,
): { result: DimensionResult; indicators: Indicators["vbc"] } {
  const { roster } = input;
  if (roster.status !== "active") {
    return {
      result: dimension("vbc", strategy, {
        unknownReason:
          "Not on the current roster; historical membership is not current value-based care participation.",
      }),
      indicators: { baselineMssp: false, differentiators: [] },
    };
  }
  const differentiators: Indicators["vbc"]["differentiators"] = [];
  const risk = stringOf(input.py2024?.get("Risk_Model"));
  if (risk === "Two-Sided") {
    differentiators.push({
      label: "Two-sided risk model",
      evidence: [py2024Ref("Risk_Model", "Two-Sided")],
    });
  }
  const programs: [string, string, boolean | null][] = [
    ["aim", "ACO Investment Model (AIM)", roster.aim],
    ["adv_pay", "Advance Payments", roster.advPay],
    ["pc_flex_agreement_status", "PC Flex agreement", roster.pcFlex],
    ["aip", "Advance Investment Payment (AIP)", roster.aip],
    ["pss", "Prepaid Shared Savings (PSS)", roster.pss],
  ];
  for (const [column, label, on] of programs) {
    if (on === true) {
      differentiators.push({
        label: `${label} participation`,
        evidence: [rosterRef(column, "Yes")],
      });
    }
  }
  const indicators: Indicators["vbc"] = { baselineMssp: true, differentiators };
  const notes = [
    "AIM, Advance Payments, PC Flex, AIP and PSS participation is shown as context and does not change this status.",
  ];
  const strong = (rationale: string, evidence: EvidenceRef[]) => ({
    result: dimension("vbc", strategy, { status: "strong", rationale, evidence, notes }),
    indicators,
  });
  if (roster.track === "enhanced") {
    const older =
      risk === "One-Sided"
        ? ` PY2024 recorded a one-sided model; the 2026 Enhanced track is the current period and takes precedence.`
        : "";
    return strong(
      `Active MSSP participant on the 2026 Enhanced track, which carries two-sided risk.${older}`,
      [rosterRef("enhanced_track", "Yes")],
    );
  }
  if (risk === "Two-Sided") {
    return strong(
      `Active MSSP participant; PY2024 risk model was Two-Sided (historical period${roster.track === "basic" ? "; the 2026 roster lists the Basic track" : ""}).`,
      [rosterRef("aco_id", "On the 2026 MSSP roster"), py2024Ref("Risk_Model", "Two-Sided")],
    );
  }
  if (risk === "One-Sided") {
    return {
      result: dimension("vbc", strategy, {
        status: "moderate",
        rationale:
          "Active MSSP participant; PY2024 risk model was One-Sided (historical period). Current-year risk level is not confirmed.",
        evidence: [rosterRef("aco_id", "On the 2026 MSSP roster"), py2024Ref("Risk_Model", risk)],
        notes,
      }),
      indicators,
    };
  }
  return {
    result: dimension("vbc", strategy, {
      unknownReason:
        roster.track === "basic"
          ? "Basic track without a PY2024 risk model: the risk level is not established, so it is Unknown rather than assumed."
          : "Risk model is not established from the roster or PY2024 results.",
      notes,
    }),
    indicators,
  };
}

function scoreScale(
  input: QualificationInput,
  strategy: ActiveStrategy,
): { result: DimensionResult; indicators: Indicators["scale"] } {
  const notes = [
    "Participant legal-name records are not verified practices or sites and are never used for scale.",
  ];
  if (!input.py2024) {
    return {
      result: dimension("scale", strategy, { unknownReason: NO_PY2024, notes }),
      indicators: { nAb: null, period: null },
    };
  }
  const cell = input.py2024.get("N_AB");
  const nAb = numberOf(cell);
  if (nAb === null || !Number.isFinite(nAb) || nAb < 1) {
    return {
      result: dimension("scale", strategy, {
        unknownReason:
          nAb === 0
            ? `${PY} reports 0 assigned beneficiaries; that is not an explicit "no deployable scope" finding.`
            : unavailableReason(cell, "Assigned beneficiaries (N_AB)"),
        notes,
      }),
      indicators: { nAb: null, period: null },
    };
  }
  const status: DimensionStatus =
    nAb >= SCALE_STRONG_MIN ? "strong" : nAb >= SCALE_MODERATE_MIN ? "moderate" : "not_met";
  return {
    result: dimension("scale", strategy, {
      status,
      rationale: `${formatInt(nAb)} assigned beneficiaries (${PY}); aggregate assignment is not reachable patients.`,
      evidence: [py2024Ref("N_AB", formatInt(nAb))],
      notes,
    }),
    indicators: { nAb, period: PY },
  };
}

function researchRefs(
  key: DimensionKey,
  research: ResearchEvidence | null | undefined,
  facts: ResearchEvidence["facts"],
): EvidenceRef[] {
  if (!research) return [];
  return facts.slice(0, 4).map((f) => ({
    id: `research:${research.runId}:${f.id}`,
    url: f.url,
    dataset: "ai_research" as const,
    period: research.completedAt.slice(0, 10),
    column: key,
    display: `${f.domain}${f.evidenceDate ? ` · ${f.evidenceDate}` : ""}`,
  }));
}

/**
 * Need, readiness and timing come only from eligible research facts classified by the explicit rules in
 * evidence.ts. A run that finds nothing meeting a criterion leaves the dimension Unknown, never Not met.
 */
function scoreResearchDimension(
  key: Exclude<ResearchDimension, "financial">,
  strategy: ActiveStrategy,
  research: ResearchEvidence | null | undefined,
  asOf: string,
  fallbackReason: string,
): DimensionResult {
  if (!research) return dimension(key, strategy, { unknownReason: fallbackReason });
  const c = classifyResearch(key, research, asOf);
  const agedNote =
    c.aged > 0
      ? ` ${c.aged} finding${c.aged === 1 ? "" : "s"} met a criterion when the research ran but ${c.aged === 1 ? "has" : "have"} aged out as of ${asOf}; ${c.aged === 1 ? "it stays" : "they stay"} visible as historical evidence.`
      : "";
  if (c.status === null) {
    const recent = RESEARCH_RULES[key].recent ? "dated (last 12 months) " : "";
    return dimension(key, strategy, {
      unknownReason:
        c.considered === 0
          ? `Research ran (${research.completedAt.slice(0, 10)}) but found no eligible ${recent}fact for this dimension. Unknown, not Not met.`
          : `Research ran (${research.completedAt.slice(0, 10)}); ${c.considered} eligible fact${c.considered === 1 ? "" : "s"} did not meet a Strong or Moderate criterion for this dimension. Unknown, not Not met.${agedNote}`,
    });
  }
  const hiringOnly =
    key === "need" &&
    c.status === "moderate" &&
    c.facts.every((f) => f.signal === "administrative_hiring");
  if (hiringOnly) {
    return dimension(key, strategy, {
      status: "moderate",
      rationale: `Administrative hiring: ${c.facts.length === 1 ? "a current job posting" : `${c.facts.length} current job postings`} for a front-office or referral role (public research, ${research.completedAt.slice(0, 10)}). Hiring is a signal of operational activity, not confirmed workflow inefficiency, purchasing intent or financial capacity, so it is Moderate at most. Posting age is measured at ${asOf}.`,
      evidence: researchRefs(key, research, c.facts),
      notes: ["Derived by deterministic rules from validated facts; the model supplies no number."],
    });
  }
  return dimension(key, strategy, {
    status: c.status,
    rationale: `${c.facts.length} eligible ${c.status === "strong" ? "direct " : ""}fact${c.facts.length === 1 ? "" : "s"} meeting the ${c.status === "strong" ? "Strong" : "Moderate"} criterion (public research, ${research.completedAt.slice(0, 10)}).${agedNote}`,
    evidence: researchRefs(key, research, c.facts),
    notes: ["Derived by deterministic rules from validated facts; the model supplies no number."],
  });
}

/** Pure arithmetic of the policy: integer numerator over known weights. */
export function computeFit(dimensions: readonly { weight: number; tier: number | null }[]): {
  coverage: number;
  numerator: number;
  lowerBound: number;
  upperBound: number;
  observedFit: number | null;
} {
  let coverage = 0;
  let numerator = 0;
  for (const d of dimensions) {
    if (d.tier === null) continue;
    coverage += d.weight;
    numerator += d.weight * d.tier;
  }
  const lowerBound = numerator / 100;
  return {
    coverage,
    numerator,
    lowerBound,
    upperBound: lowerBound + (100 - coverage),
    // Round half up in integers: floor((2n + c) / 2c). Zero coverage has no fit.
    observedFit: coverage === 0 ? null : Math.floor((2 * numerator + coverage) / (2 * coverage)),
  };
}

/** Group precedence on integers: historical, coverage below 70, then fit 75 against the numerator. */
export function dispositionFor(args: {
  rosterStatus: "active" | "historical_only";
  coverage: number;
  numerator: number;
}): Disposition {
  if (args.rosterStatus === "historical_only") {
    return {
      key: "historical_only",
      label: "Historical only",
      reason:
        "Not on the current roster; excluded from ranking and never outreach-eligible from history alone.",
    };
  }
  if (args.coverage < QUALIFIED_COVERAGE_MIN) {
    return {
      key: "research_required",
      label: "Research required",
      reason: `Evidence coverage is ${args.coverage}%, below the minimum of ${QUALIFIED_COVERAGE_MIN}%. A score on partial evidence is not a reliable ranking.`,
    };
  }
  if (args.numerator >= PRIORITY_FIT_MIN * args.coverage) {
    return {
      key: "priority",
      label: "Priority",
      reason: `Observed fit is at least ${PRIORITY_FIT_MIN} with coverage of at least ${QUALIFIED_COVERAGE_MIN}%.`,
    };
  }
  return {
    key: "review",
    label: "Review",
    reason: `Observed fit is below ${PRIORITY_FIT_MIN} with coverage of at least ${QUALIFIED_COVERAGE_MIN}%.`,
  };
}

function explain(
  dims: DimensionResult[],
  indicators: Indicators,
  coverage: number,
  hasPy2024: boolean,
): WhyItem[] {
  const by = (k: DimensionKey) => dims.find((d) => d.key === k) as DimensionResult;
  const items: WhyItem[] = [];
  const scale = by("scale");
  if (scale.status !== null) {
    items.push({
      kind: scale.status === "not_met" ? "context" : "strength",
      text: `Scale: ${scale.rationale}`,
      evidence: scale.evidence,
    });
  }
  const fin = by("financial");
  if (fin.status === "strong" || fin.status === "moderate") {
    items.push({
      kind: "strength",
      text: `${fin.rationale} This is capacity evidence, not a confirmed software budget.`,
      evidence: fin.evidence,
    });
  } else if (fin.status === "not_met") {
    items.push({ kind: "caution", text: fin.rationale, evidence: fin.evidence });
  }
  const vbc = by("vbc");
  if (vbc.status !== null) {
    items.push({
      kind: vbc.status === "strong" ? "strength" : "context",
      text: `Value-based care: ${vbc.rationale}`,
      evidence: vbc.evidence,
    });
  }
  if (!hasPy2024) {
    items.push({
      kind: "caution",
      text: "No PY2024 result record: scale and financial evidence are unavailable, not zero.",
      evidence: [],
    });
  }
  if (indicators.funding.aipIndicatorsDiffer) {
    items.push({
      kind: "caution",
      text: "AIP indicators differ between the 2026 roster and PY2024. Both are preserved; review before relying on either.",
      evidence: [
        rosterRef("aip", String(indicators.funding.rosterAip ? "Yes" : "No")),
        py2024Ref("AIP", String(indicators.funding.py2024Aip ? "Yes" : "No")),
      ],
    });
  }
  items.push({
    kind: "caution",
    text: "Software procurement budget is unknown unless direct research evidence says otherwise. CMS data shows historical capacity only.",
    evidence: [],
  });
  const researchKeys = ["need", "readiness", "timing"] as const;
  for (const k of researchKeys) {
    const d = by(k);
    if (d.status !== null) {
      items.push({ kind: "strength", text: `${d.label}: ${d.rationale}`, evidence: d.evidence });
    }
  }
  const missing = researchKeys.filter((k) => by(k).enabled && by(k).status === null);
  if (missing.length > 0) {
    items.push({
      kind: "unknown",
      text: `${missing.map((k) => by(k).label.toLowerCase()).join(", ")} ${missing.length === 1 ? "has" : "have"} no qualifying verified evidence yet (evidence coverage ${coverage}%).`,
      evidence: [],
    });
  }
  return items;
}

export function scoreOrganization(
  input: QualificationInput,
  strategy: ActiveStrategy = DEFAULT_ACTIVE_STRATEGY,
): Qualification {
  const financial = scoreFinancial(input, strategy);
  const vbc = scoreVbc(input, strategy);
  const scale = scoreScale(input, strategy);

  const byKey: Record<DimensionKey, DimensionResult> = {
    need: scoreResearchDimension(
      "need",
      strategy,
      input.research,
      input.asOf,
      "No CMS evidence of operational need. Requires public workflow evidence from research; workflow ideas are hypotheses, not evidence.",
    ),
    financial: financial.result,
    vbc: vbc.result,
    readiness: scoreResearchDimension(
      "readiness",
      strategy,
      input.research,
      input.asOf,
      "No verified technology adoption or modernization evidence in CMS data. Requires research.",
    ),
    scale: scale.result,
    timing: scoreResearchDimension(
      "timing",
      strategy,
      input.research,
      input.asOf,
      "No relevant timing event is established; none is inferred from CMS data. Requires research.",
    ),
  };
  const dimensions = DIMENSION_ORDER.map((key) => byKey[key]);
  const fit = computeFit(dimensions);

  const py2024Aip = boolOf(input.py2024?.get("AIP"));
  const indicators: Indicators = {
    financial: financial.indicators,
    vbc: vbc.indicators,
    funding: {
      rosterAip: input.roster.aip,
      py2024Aip,
      pss: input.roster.pss,
      aipIndicatorsDiffer:
        input.roster.aip !== null && py2024Aip !== null && input.roster.aip !== py2024Aip,
    },
    scale: scale.indicators,
  };
  const disposition = dispositionFor({
    rosterStatus: input.roster.status,
    coverage: fit.coverage,
    numerator: fit.numerator,
  });
  return {
    policyVersion: strategy.policyKey,
    strategyRevision: strategy.revision,
    rankable: input.roster.status === "active",
    dimensions,
    ...fit,
    observedFit: fit.coverage >= MIN_COVERAGE_FOR_OBSERVED_FIT ? fit.observedFit : null,
    disposition,
    why: explain(dimensions, indicators, fit.coverage, input.py2024 !== null),
    hypotheses: buildHypotheses(input),
    indicators,
  };
}

type Rankable = {
  externalId: string;
  q: Pick<Qualification, "coverage" | "observedFit" | "rankable">;
};

/** 0 = qualified (coverage 70 or more), 1 = research required, 2 = not rankable (historical). */
const groupOf = (q: Rankable["q"]): 0 | 1 | 2 =>
  !q.rankable ? 2 : q.coverage >= QUALIFIED_COVERAGE_MIN ? 0 : 1;

/**
 * One ranking for every consumer (D48, supersedes D35). Qualified accounts (Priority and Review) by
 * observed fit, then coverage, then ACO ID. Research-required accounts follow, by coverage descending
 * (closest to qualifying first) then ACO ID, so evidence collection is prioritized and an incomplete
 * score never outranks a qualified one. Historical-only accounts are last. No scale, savings or name
 * tie-break is used.
 */
export function compareQualification(a: Rankable, b: Rankable): number {
  const ga = groupOf(a.q);
  const gb = groupOf(b.q);
  if (ga !== gb) return ga - gb;
  if (ga === 0) {
    const fit = (b.q.observedFit ?? -1) - (a.q.observedFit ?? -1);
    if (fit !== 0) return fit;
  }
  return b.q.coverage - a.q.coverage || a.externalId.localeCompare(b.externalId);
}

export type { Tier };
