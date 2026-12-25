/**
 * Value-state taxonomy shared by every source field (DATA_SOURCES "Value-state taxonomy").
 * A non-present state is never coerced to zero or to a default.
 */
export type CellValue = string | number | boolean | string[];

export type Cell =
  | { state: "present"; value: CellValue }
  | { state: "missing" }
  | { state: "suppressed"; raw: string }
  | { state: "not_applicable"; raw: string }
  | { state: "unclassified"; raw: string }
  | { state: "invalid"; raw: string; reason: string };

export const MAX_RAW_LENGTH = 80;

/** Bounds raw source text kept next to an invalid or sentinel cell. */
export function boundRaw(raw: string): string {
  return raw.length > MAX_RAW_LENGTH ? `${raw.slice(0, MAX_RAW_LENGTH)}…` : raw;
}

export const missing = (): Cell => ({ state: "missing" });
export const present = (value: CellValue): Cell => ({ state: "present", value });
export const invalid = (raw: string, reason: string): Cell => ({
  state: "invalid",
  raw: boundRaw(raw),
  reason,
});
export const notApplicable = (raw: string): Cell => ({
  state: "not_applicable",
  raw: boundRaw(raw),
});
