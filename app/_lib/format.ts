const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** ISO date (YYYY-MM-DD) -> "Jan 1, 2026". Anything else is returned untouched. */
export function formatDate(value: string): string {
  const m = DATE.exec(value);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${month} ${Number(m[3])}, ${m[1]}` : value;
}

export const formatDay = (ms: number): string =>
  formatDate(new Date(ms).toISOString().slice(0, 10));

export function formatTimestamp(ms: number | null): string {
  if (ms === null) return "—";
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

export const shortHash = (hash: string | null): string => (hash ? `${hash.slice(0, 12)}…` : "—");

/** Only http(s) URLs become links; anything else stays inert text (external content is data). */
export function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export const formatInt = (n: number): string => n.toLocaleString("en-US");

export const formatUsd = (micros: number): string =>
  `$${(micros / 1_000_000).toFixed(micros > 0 && micros < 1_000_000 ? 4 : 2)}`;

/** Compact dollars for grant totals: 1,250,000 -> "$1.3M". */
export const formatUsdCompact = (dollars: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(dollars);

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
