/**
 * Spend arithmetic for the optional model features. Money is integer micro-dollars (1 USD = 1,000,000).
 * Both paid models cost the same: $2/MTok input, $10/MTok output, $0.10/MTok cache read and $2.50/MTok
 * cache write. From the Anthropic docs, checked 2026-12-10, and the OpenAI docs, checked 2026-12-31.
 */
/** Can look for a demo in place of the model on this computer. */
export const AI_MODEL = "claude-sonnet-5-5";
export const AI_MODEL_NAME = "Claude Sonnet 5.5";
/** Works for the seven research agents. */
export const RESEARCH_MODEL = "gpt-6.2-sol";
export const RESEARCH_MODEL_NAME = "GPT-6.2 Sol";
const NAMES: Record<string, string> = {
  [AI_MODEL]: AI_MODEL_NAME,
  [RESEARCH_MODEL]: RESEARCH_MODEL_NAME,
};
export const modelName = (id: string) => NAMES[id] ?? id;
/** Defaults for a new workspace. Both limits apply independently. */
export const DEFAULT_BUDGET_MICROS = 5_000_000;
export const DEFAULT_MODEL_RUNS = 10;

const MICROS_PER_INPUT_TOKEN = 2;
const MICROS_PER_OUTPUT_TOKEN = 10;
const MICROS_PER_CACHE_READ_TOKEN = 0.1;
const MICROS_PER_CACHE_WRITE_TOKEN = 2.5;

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export const emptyUsage = (): Usage => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});

/** Actual cost of reported usage, rounded up so the ledger never under-counts. */
export function costMicros(u: Usage): number {
  return Math.ceil(
    u.inputTokens * MICROS_PER_INPUT_TOKEN +
      u.outputTokens * MICROS_PER_OUTPUT_TOKEN +
      u.cacheReadTokens * MICROS_PER_CACHE_READ_TOKEN +
      u.cacheWriteTokens * MICROS_PER_CACHE_WRITE_TOKEN,
  );
}

/**
 * Worst case for one call. Even dense text has more than two characters to a token, and output is bounded
 * by the call itself. Reserved before the paid call; the unused part is released afterwards.
 */
export const callReserveMicros = (characters: number, maxOutputTokens: number) =>
  costMicros({
    ...emptyUsage(),
    cacheWriteTokens: Math.ceil(characters / 2),
    outputTokens: maxOutputTokens,
  });

/** What must be left before a research run may start with AI: its largest call. */
export const RUN_RESERVE_MICROS = callReserveMicros(60_000, 8_000);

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
