/** Provider credit accounting in integer tenths of a credit (D41). Pure admission and charge checks. */

/** Company Intelligence micro tier price per company (feasibility run: 0.3 credits). */
export const CI_PRICE_TENTHS = 3;
/** Reserved per run before the call; deliberately above the price so a small overrun still fits. */
export const RESERVE_TENTHS = 5;
export const MAX_BATCH = 10;
export const CONCURRENCY = 2;
export const FRESH_DAYS = 30;

export type CreditState = { limitTenths: number; spentTenths: number; reservedTenths: number };
export type ReserveDecision =
  | { ok: true }
  | { ok: false; reason: "live_disabled" | "budget_exhausted" };

/** A limit of zero (or no budget row) means live provider calls are disabled. */
export function canReserveCredits(
  state: CreditState | null,
  estimateTenths: number,
): ReserveDecision {
  if (!state || state.limitTenths <= 0) return { ok: false, reason: "live_disabled" };
  if (state.spentTenths + state.reservedTenths + estimateTenths > state.limitTenths) {
    return { ok: false, reason: "budget_exhausted" };
  }
  return { ok: true };
}

/** Provider-reported credits to tenths, or null when absent or not a finite non-negative number. */
export function creditsToTenths(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;
  return Math.round(raw * 10);
}

/** What to charge when a run ends. Anything that cannot be proven free or exact is charged at the reservation. */
export type Billing =
  | { kind: "none" } // the provider rejected the request before doing work
  | { kind: "known"; tenths: number } // the provider reported the charge
  | { kind: "unknown" }; // ambiguous (timeout, 5xx, accepted job without a result)

export function settledTenths(billing: Billing, reservedTenths: number): number {
  if (billing.kind === "none") return 0;
  if (billing.kind === "known") return billing.tenths;
  return reservedTenths;
}
