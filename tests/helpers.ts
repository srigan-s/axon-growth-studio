import { readFileSync } from "node:fs";
import { ROSTER_RETAINED_COLUMNS } from "../domain/roster/columns";

export const FIXTURE_PATH = "fixtures/roster/mssp-roster-2026.sanitized.csv";
export const MANIFEST_PATH = "fixtures/roster/manifest.json";

export const fixtureBytes = (): Uint8Array => new Uint8Array(readFileSync(FIXTURE_PATH));
export const manifest = () => JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));

const quote = (cell: string) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

/** A valid synthetic row (not a real organization) keyed by retained column. */
export function validRow(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    aco_id: "A9001",
    aco_name: "Synthetic Test ACO",
    aco_service_area: "AZ, NV",
    agreement_period_num: "1",
    initial_start_date: "01/01/2025",
    current_start_date: "1/1/2025",
    "re-entering_aco": "0",
    basic_track: "1",
    basic_track_level: "B",
    enhanced_track: "0",
    high_revenue_aco: "0",
    low_revenue_aco: "1",
    adv_pay: "0",
    aim: "0",
    aip: "0",
    pss: "0",
    "snf_3-day_rule_waiver": "0",
    prospective_assignment: "0",
    retrospective_assignment: "1",
    aco_public_reporting_website: "https://example.org/reporting",
    pc_flex_agreement_status: "0",
    ...overrides,
  };
}

export function toCsv(
  rows: Record<string, string>[],
  columns: readonly string[] = ROSTER_RETAINED_COLUMNS,
  eol = "\n",
): string {
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((c) => quote(row[c] ?? "")).join(","));
  return lines.join(eol) + eol;
}

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
