import type { Cell } from "../../domain/values";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** ISO date (YYYY-MM-DD) -> "Jan 1, 2026". Anything else is returned untouched. */
export function formatDate(value: string): string {
  const m = DATE.exec(value);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${month} ${Number(m[3])}, ${m[1]}` : value;
}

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

export type Rendered =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "state"; label: string; raw?: string };

/** Never coerces a non-present state into a value: each state keeps an explicit label. */
export function renderCell(column: string, cell: Cell): Rendered {
  switch (cell.state) {
    case "present": {
      const v = cell.value;
      if (typeof v === "boolean") return { kind: "text", text: v ? "Yes" : "No" };
      if (Array.isArray(v)) return { kind: "text", text: v.join(", ") };
      if (typeof v === "number") return { kind: "text", text: String(v) };
      if (column.endsWith("_date")) return { kind: "text", text: formatDate(v) };
      if (column === "aco_public_reporting_website") {
        const href = safeHttpUrl(v);
        if (href) return { kind: "link", text: v, href };
      }
      return { kind: "text", text: v };
    }
    case "missing":
      return { kind: "state", label: "Not provided" };
    case "not_applicable":
      return { kind: "state", label: "Not applicable", raw: cell.raw };
    case "suppressed":
      return { kind: "state", label: "Suppressed", raw: cell.raw };
    case "unclassified":
      return { kind: "state", label: "Unclassified", raw: cell.raw };
    case "invalid":
      return { kind: "state", label: "Invalid", raw: cell.raw };
  }
}

export { formatInt, formatUsdCompact } from "../../domain/qualification/format";

/** "Evidence 50%" style helpers keep coverage visibly separate from the score. */
export const tierLabel = (tier: number | null): string =>
  tier === null ? "Unknown" : `Tier ${tier}`;
