import type { Cell } from "../values";
import type { RosterCell } from "./parse";

export type RosterOrgSummary = {
  externalId: string;
  name: string;
  states: string[];
  track: "basic" | "enhanced" | "unknown";
  basicLevel: string | null;
  agreementPeriodNum: number | null;
  aip: boolean | null;
  pss: boolean | null;
};

function find(cells: readonly RosterCell[], column: string): Cell {
  return cells.find((entry) => entry.column === column)?.cell ?? { state: "missing" };
}
const text = (cell: Cell): string | null =>
  cell.state === "present" && typeof cell.value === "string" ? cell.value : null;
const flag = (cell: Cell): boolean | null =>
  cell.state === "present" && typeof cell.value === "boolean" ? cell.value : null;

/** Denormalized facets used for directory filtering. Source of truth stays in the staged record. */
export function summarizeRosterRecord(cells: readonly RosterCell[]): RosterOrgSummary {
  const states = find(cells, "aco_service_area");
  const period = find(cells, "agreement_period_num");
  const basic = flag(find(cells, "basic_track"));
  const enhanced = flag(find(cells, "enhanced_track"));
  return {
    externalId: text(find(cells, "aco_id")) ?? "",
    name: text(find(cells, "aco_name")) ?? "",
    states: states.state === "present" && Array.isArray(states.value) ? states.value : [],
    track: basic ? "basic" : enhanced ? "enhanced" : "unknown",
    basicLevel: text(find(cells, "basic_track_level")),
    agreementPeriodNum:
      period.state === "present" && typeof period.value === "number" ? period.value : null,
    aip: flag(find(cells, "aip")),
    pss: flag(find(cells, "pss")),
  };
}
