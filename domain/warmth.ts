/**
 * Warmth: is there a sourced reason to talk to this organization now, and someone to talk to?
 * Kept apart from fit on purpose. It never changes fit, coverage or ranking.
 */
export const WARMTH_SIGNALS = {
  hiring: { name: "Hiring computational chemists", points: 30, dated: false },
  funding: { name: "New funding", points: 25, dated: true },
  leadership: { name: "New R&D leader", points: 20, dated: true },
  investment: { name: "Investing in computational tools", points: 15, dated: true },
  people: { name: "Relevant person found", points: 10, dated: false },
} as const;
export type SignalKey = keyof typeof WARMTH_SIGNALS;
export const SIGNAL_KEYS = Object.keys(WARMTH_SIGNALS) as SignalKey[];

/** Sixtyfour calls 65 and above "Established". */
export const MIN_CONFIDENCE = 65;
export const WARM_AT = 50;
export const RECENT_MONTHS = 12;

/** `unverified` means it was reported, but without a source, a recent date or enough confidence. */
export type SignalStatus = "found" | "not_found" | "unverified" | "unknown";
export interface Signal {
  key: SignalKey;
  status: SignalStatus;
  detail: string | null;
  date: string | null;
  confidence: number | null;
  sources: string[];
}

/** Null when none of the timing signals could be checked: unknown is never zero. */
export function warmthScore(signals: Signal[]): number | null {
  const checked = signals.some(
    (s) => s.key !== "people" && (s.status === "found" || s.status === "not_found"),
  );
  if (!checked) return null;
  return signals.reduce((n, s) => n + (s.status === "found" ? WARMTH_SIGNALS[s.key].points : 0), 0);
}

export const warmthLabel = (score: number | null): string =>
  score === null
    ? "Unknown"
    : score >= WARM_AT
      ? "Warm"
      : score > 0
        ? "Some signals"
        : "No signals";

/** Accepts YYYY-MM or YYYY-MM-DD. A year alone is too vague to call recent. */
export function isRecent(date: string | null, now: number): boolean {
  if (!date || !/^\d{4}-\d{2}(-\d{2})?$/.test(date)) return false;
  const at = Date.parse(date.length === 7 ? `${date}-01` : date);
  if (Number.isNaN(at)) return false;
  const from = new Date(now);
  from.setUTCMonth(from.getUTCMonth() - RECENT_MONTHS);
  return at >= from.getTime() && at <= now + 86_400_000;
}
