import { type BudgetState, usd } from "./budget";

/**
 * Why research cannot start right now. Dollars, the run allowance and in-flight work are separate
 * causes with separate wording; every active restriction is listed, none is hidden behind another.
 * Display only: admission is enforced by canReserve and beginRun in the backend.
 */
export type RestrictionCode =
  | "budget_exhausted"
  | "funds_reserved"
  | "run_allowance_exhausted"
  | "run_in_progress";

export type Restriction = { code: RestrictionCode; title: string; detail: string };

export function restrictionsOf(
  s: BudgetState,
  reserveMicros: number,
  runInProgress = false,
): Restriction[] {
  const out: Restriction[] = [];
  const free = Math.max(0, s.limitMicros - s.spentMicros - s.reservedMicros);
  if (s.spentMicros + reserveMicros > s.limitMicros) {
    out.push({
      code: "budget_exhausted",
      title: "Monetary budget exhausted",
      detail: `${usd(free)} remains of ${usd(s.limitMicros)}, less than the ${usd(reserveMicros)} each run reserves.`,
    });
  } else if (s.spentMicros + s.reservedMicros + reserveMicros > s.limitMicros) {
    out.push({
      code: "funds_reserved",
      title: "Budget held for a run in progress",
      detail: `${usd(s.reservedMicros)} is reserved by running work and is released or charged when it finishes.`,
    });
  }
  if (s.realRunsStarted >= s.realRunsLimit) {
    out.push({
      code: "run_allowance_exhausted",
      title: "Research run allowance reached",
      detail: `${s.realRunsStarted} of ${s.realRunsLimit} allowed research runs are used. Raising the allowance needs owner approval.`,
    });
  }
  if (runInProgress) {
    out.push({
      code: "run_in_progress",
      title: "Another research run is in progress",
      detail: "Research runs one at a time per workspace.",
    });
  }
  return out;
}

export const runsLabel = (s: Pick<BudgetState, "realRunsStarted" | "realRunsLimit">) =>
  `${s.realRunsStarted} of ${s.realRunsLimit} runs`;
