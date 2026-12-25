import type { DimensionKey } from "./types";

/**
 * Qualification semantics, M4.1 / D48 (supersedes the MVP tier model and the parts of D34 and D35
 * listed in D48). Statuses map Strong = 100, Moderate = 50, Not met = 0; Unknown is excluded from fit
 * and coverage. Nothing here is calibrated and none of it predicts conversion or procurement.
 * Weights are the DEFAULTS; a workspace strategy (config.ts) may change them.
 */
export const SEMANTICS_VERSION = "m4.1-2026-12";

export const ACO_WEIGHTS: Record<DimensionKey, number> = {
  need: 25,
  financial: 20,
  vbc: 20,
  readiness: 15,
  scale: 10,
  timing: 10,
};

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  need: "Operational need",
  financial: "Financial signals",
  vbc: "Value-based care alignment",
  readiness: "Adoption readiness",
  scale: "Scale",
  timing: "Timing",
};

export const DIMENSION_ORDER: readonly DimensionKey[] = [
  "need",
  "financial",
  "vbc",
  "readiness",
  "scale",
  "timing",
];

/** Status to score. Unknown has no score: it is excluded, never zero. */
export const STATUS_SCORE = { strong: 100, moderate: 50, not_met: 0 } as const;

/** Scale: PY2024 assigned beneficiaries (N_AB). Strong >= 15,000; Moderate 5,000-14,999; Not met 1-4,999. */
export const SCALE_STRONG_MIN = 15_000;
export const SCALE_MODERATE_MIN = 5_000;

/**
 * Explicit user-selected scale FILTERS (directory and discovery) compare assigned beneficiaries against
 * these minimums. They are independent of the Strong/Moderate scale status, so a stored filter keeps
 * its meaning. Keys are the legacy filter tier values.
 */
export const SCALE_FILTER_MIN_N_AB: Readonly<Record<number, number>> = {
  0: 0,
  25: 1,
  50: 5_000,
  75: 15_000,
  100: 50_000,
};
export const meetsScaleFilter = (nAb: number | null, filterTier: number): boolean =>
  filterTier <= 0 || (nAb ?? 0) >= (SCALE_FILTER_MIN_N_AB[filterTier] ?? Number.POSITIVE_INFINITY);

/** Qualification group cutoffs, compared on integers (numerator >= cutoff x coverage). */
export const PRIORITY_FIT_MIN = 75;
export const QUALIFIED_COVERAGE_MIN = 70;
/** Observed fit is hidden below this coverage. */
export const MIN_COVERAGE_FOR_OBSERVED_FIT = 30;

/** Participant legal-name records at or above this count seed the "network" discovery hypothesis. */
export const LARGE_PARTICIPANT_LIST = 100;

/** Stated for the UI and docs. These are decisions, not findings. */
export const MVP_ASSUMPTIONS: readonly string[] = [
  "A1. Weights, status scores, scale bands and group cutoffs are provisional prototype defaults, not calibrated and not predictions of conversion or procurement.",
  "A2. Statuses: Strong = 100, Moderate = 50, Not met = 0. Missing, ambiguous or insufficient evidence is Unknown and is excluded from fit and coverage; it is never treated as Not met. Disabled dimensions contribute to neither.",
  "A3. CMS public data scores Scale, VBC alignment and the Moderate or Not met financial states. Positive PY2024 earned savings is Moderate financial evidence; zero or negative savings is Not met when no stronger evidence exists. Savings are never read as a software purchasing budget.",
  "A4. Value-based care: two-sided risk (2026 Enhanced track, or PY2024 Two-Sided risk model) is Strong; one-sided risk is Moderate. A 2026 Enhanced roster track takes precedence over an older PY2024 result. A Basic track without a PY2024 risk model is Unknown.",
  "A5. Scale uses PY2024 assigned beneficiaries with the year shown; participant legal-name records are never site counts. PY2025 is not scored.",
  "A6. Need, readiness, timing and financial Strong or Moderate come only from eligible research facts whose attribution, signal and (for timing and financial) recency satisfy the explicit criterion for that dimension. Direct attribution alone is not enough. A fact that meets no criterion leaves the dimension Unknown. Not met is unreachable from public research and is never fabricated.",
  "A7. Groups: Priority is observed fit 75 or more with coverage 70 or more; Review is below 75 with coverage 70 or more; Research required is coverage below 70. Observed fit is hidden below coverage 30. Workflow opportunities are discovery hypotheses and never change a score.",
];
