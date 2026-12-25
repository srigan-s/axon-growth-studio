/**
 * Spend arithmetic for the bounded AI features. Money is integer micro-dollars (1 USD = 1,000,000).
 * Prices verified from the Anthropic docs on 2026-12-10: Claude Sonnet 5.5 $2/MTok input, $10/MTok
 * output, $0.10/MTok cache read, cache write 1.25x input; web search $10 per 1,000 searches; web fetch
 * has no charge beyond tokens.
 */
export const AI_MODEL = "claude-sonnet-5-5";
export const HARD_BUDGET_LIMIT_MICROS = 5_000_000; // $5 total overnight cap
// Cumulative cap on live research runs. Owner-authorized: 3 -> 5 (Block I, 2026-12-10), 5 -> 10 (Block L).
// The dollar budget above is independent and still binds first if runs cost more than expected.
export const MAX_REAL_RESEARCH_RUNS = 10;
export const MAX_SEARCHES_PER_RUN = 5;
export const MAX_FETCHES_PER_RUN = 5;
export const MAX_FETCH_CONTENT_TOKENS = 6_000;
export const RESEARCH_MAX_OUTPUT_TOKENS = 12_000;
export const OUTREACH_MAX_OUTPUT_TOKENS = 5_000;

const MICROS_PER_INPUT_TOKEN = 2;
const MICROS_PER_OUTPUT_TOKEN = 10;
const MICROS_PER_CACHE_READ_TOKEN = 0.1;
const MICROS_PER_CACHE_WRITE_TOKEN = 2.5;
const MICROS_PER_SEARCH = 10_000;

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  searches: number;
  fetches: number;
};

export const emptyUsage = (): Usage => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  searches: 0,
  fetches: 0,
});

/** Actual cost of reported usage, rounded up so the ledger never under-counts. */
export function costMicros(u: Usage): number {
  return Math.ceil(
    u.inputTokens * MICROS_PER_INPUT_TOKEN +
      u.outputTokens * MICROS_PER_OUTPUT_TOKEN +
      u.cacheReadTokens * MICROS_PER_CACHE_READ_TOKEN +
      u.cacheWriteTokens * MICROS_PER_CACHE_WRITE_TOKEN +
      u.searches * MICROS_PER_SEARCH,
  );
}

/**
 * Reservation for one research run: the worst case the configured limits allow. Input is bounded by
 * 11 sampling passes over a context that cannot exceed ~63k tokens; output by max_tokens; searches by
 * max_uses. Reserved BEFORE the paid call; the difference is released when actual usage is known.
 */
export const RESEARCH_RESERVE_MICROS = costMicros({
  inputTokens: 400_000,
  outputTokens: RESEARCH_MAX_OUTPUT_TOKENS,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  searches: MAX_SEARCHES_PER_RUN,
  fetches: 0,
});

export const OUTREACH_RESERVE_MICROS = costMicros({
  inputTokens: 20_000,
  outputTokens: OUTREACH_MAX_OUTPUT_TOKENS,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  searches: 0,
  fetches: 0,
});

export type BudgetState = {
  limitMicros: number;
  spentMicros: number;
  reservedMicros: number;
  realRunsStarted: number;
  realRunsLimit: number;
};

export type ReserveDecision =
  | { ok: true }
  | { ok: false; reason: "budget_exhausted" | "run_limit_reached" };

/** Pure admission check used by the reserving mutation. */
export function canReserve(
  state: BudgetState,
  estimate: number,
  countsAsRun: boolean,
): ReserveDecision {
  if (countsAsRun && state.realRunsStarted >= state.realRunsLimit) {
    return { ok: false, reason: "run_limit_reached" };
  }
  if (state.spentMicros + state.reservedMicros + estimate > state.limitMicros) {
    return { ok: false, reason: "budget_exhausted" };
  }
  return { ok: true };
}

export const usd = (micros: number): string => `$${(micros / 1_000_000).toFixed(3)}`;
