/**
 * Acquisition strategy for deterministic discovery (Block H1).
 *
 * A strategy only configures HARD ELIGIBILITY FILTERS and the batch shape. It never changes the
 * qualification policy, its weights or the ranking. Everything here is a pure function.
 */
export const STRATEGY_VERSION = "discovery-strategy-v2";
export const PRESET_ID = "established_vbc";
export const PRESET_LABEL = "Established value-based care organizations";

/** Scale uses the policy's tiers over PY2024 assigned beneficiaries (SCALE_BINS), not a free number. */
export const SCALE_TIERS = [
  { tier: 0, label: "Any scale" },
  { tier: 50, label: "5,000+ assigned beneficiaries" },
  { tier: 75, label: "15,000+ assigned beneficiaries" },
  { tier: 100, label: "50,000+ assigned beneficiaries" },
] as const;
export type ScaleTier = (typeof SCALE_TIERS)[number]["tier"];

export const MIN_BATCH_SIZE = 1;
export const MAX_BATCH_SIZE = 25;

export type Strategy = {
  presetId: typeof PRESET_ID;
  /** Two-letter state codes; empty means every state. An ACO matches if any of its states match. */
  states: string[];
  track: "any" | "basic" | "enhanced";
  minScaleTier: ScaleTier;
  requireEarnedSavings: boolean;
  requireDifferentiatedVbc: boolean;
  batchSize: number;
  /** Share of the batch reserved for new-account exploration (0-100); the rest is follow-up. */
  explorationPct: number;
};

/** Acquisition hypotheses, not a validated Beacon ideal customer profile. */
export const DEFAULT_STRATEGY: Strategy = {
  presetId: PRESET_ID,
  states: [],
  track: "any",
  // D48: no default hard filters. Savings, risk model and scale are weighted by the qualification
  // strategy, not used to exclude accounts. Users may still select any of these explicitly.
  minScaleTier: 0,
  requireEarnedSavings: false,
  requireDifferentiatedVbc: false,
  batchSize: 10,
  explorationPct: 70,
};

const STATE_CODE = /^[A-Z]{2}$/;

export type StrategyValidation = { ok: true; strategy: Strategy } | { ok: false; errors: string[] };

/** Validates and normalizes (sorted unique state codes). Never trusts the caller's shape. */
export function validateStrategy(input: unknown): StrategyValidation {
  const errors: string[] = [];
  const s = (input ?? {}) as Record<string, unknown>;
  if (s.presetId !== PRESET_ID) errors.push("Unknown strategy preset.");
  const states = Array.isArray(s.states) ? s.states : null;
  if (!states || !states.every((x) => typeof x === "string" && STATE_CODE.test(x))) {
    errors.push("States must be two-letter codes.");
  }
  if (states && states.length > 60) errors.push("Too many states.");
  if (s.track !== "any" && s.track !== "basic" && s.track !== "enhanced") {
    errors.push("Track must be any, basic or enhanced.");
  }
  if (!SCALE_TIERS.some((t) => t.tier === s.minScaleTier)) errors.push("Unknown scale tier.");
  if (typeof s.requireEarnedSavings !== "boolean") errors.push("requireEarnedSavings is required.");
  if (typeof s.requireDifferentiatedVbc !== "boolean") {
    errors.push("requireDifferentiatedVbc is required.");
  }
  const size = s.batchSize;
  if (
    typeof size !== "number" ||
    !Number.isInteger(size) ||
    size < MIN_BATCH_SIZE ||
    size > MAX_BATCH_SIZE
  ) {
    errors.push(`Batch size must be a whole number from ${MIN_BATCH_SIZE} to ${MAX_BATCH_SIZE}.`);
  }
  const pct = s.explorationPct;
  if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 0 || pct > 100) {
    errors.push("Exploration share must be a whole number from 0 to 100.");
  }
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    strategy: {
      presetId: PRESET_ID,
      states: [...new Set(states as string[])].sort(),
      track: s.track as Strategy["track"],
      minScaleTier: s.minScaleTier as ScaleTier,
      requireEarnedSavings: s.requireEarnedSavings as boolean,
      requireDifferentiatedVbc: s.requireDifferentiatedVbc as boolean,
      batchSize: size as number,
      explorationPct: pct as number,
    },
  };
}

/** Stable text of the strategy, used for hashing. Field order is fixed. */
export const canonicalStrategy = (s: Strategy): string =>
  JSON.stringify([
    STRATEGY_VERSION,
    s.presetId,
    s.states,
    s.track,
    s.minScaleTier,
    s.requireEarnedSavings,
    s.requireDifferentiatedVbc,
    s.batchSize,
    s.explorationPct,
  ]);

/** Slots per category. Rounding goes to exploration so the two always sum to the batch size. */
export function allocationOf(s: Pick<Strategy, "batchSize" | "explorationPct">): {
  exploration: number;
  followUp: number;
} {
  const exploration = Math.round((s.batchSize * s.explorationPct) / 100);
  return { exploration, followUp: s.batchSize - exploration };
}

export const scaleTierLabel = (tier: number): string =>
  SCALE_TIERS.find((t) => t.tier === tier)?.label ?? `Tier ${tier}`;

/** One line describing the effective filters, in business terms. */
export function summarizeStrategy(s: Strategy): string {
  const parts = [
    s.states.length > 0 ? s.states.join(", ") : "All states",
    s.track === "any" ? "Any track" : s.track === "basic" ? "BASIC track" : "ENHANCED track",
    s.minScaleTier > 0 ? scaleTierLabel(s.minScaleTier) : "Any scale",
  ];
  if (s.requireEarnedSavings) parts.push("Earned savings");
  if (s.requireDifferentiatedVbc) parts.push("Differentiated value-based care");
  return parts.join(" · ");
}

/** One plain sentence describing what the strategy looks for. Generated from the criteria, so it cannot drift. */
export function describeStrategy(s: Strategy): string {
  const track = s.track === "any" ? "" : `${s.track === "basic" ? "BASIC" : "ENHANCED"}-track `;
  const where = s.states.length > 0 ? ` in ${s.states.join(", ")}` : "";
  const traits = [
    s.minScaleTier > 0 ? scaleTierLabel(s.minScaleTier) : null,
    s.requireEarnedSavings ? "earned shared savings" : null,
    s.requireDifferentiatedVbc ? "differentiated value-based care" : null,
  ].filter((x): x is string => x !== null);
  const list =
    traits.length === 0
      ? ""
      : traits.length === 1
        ? ` with ${traits[0]}`
        : ` with ${traits.slice(0, -1).join(", ")} and ${traits[traits.length - 1]}`;
  return `Established ${track}ACOs${where}${list}.`;
}
