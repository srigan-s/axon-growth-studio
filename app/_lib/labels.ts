/** Display metadata for the 21 retained roster columns. Meanings follow docs/DATA_SOURCES.md. */
export type FieldMeta = { label: string; group: string; note?: string };

export const FIELD_GROUPS = [
  "Identity",
  "Agreement",
  "Track",
  "Payment and investment programs",
  "Assignment and waivers",
  "Public reporting",
] as const;

export const FIELD_META: Record<string, FieldMeta> = {
  aco_id: { label: "ACO ID", group: "Identity" },
  aco_name: { label: "ACO name", group: "Identity" },
  aco_service_area: { label: "Service area (states)", group: "Identity" },
  agreement_period_num: { label: "Agreement period", group: "Agreement" },
  initial_start_date: { label: "Initial start date", group: "Agreement" },
  current_start_date: { label: "Current start date", group: "Agreement" },
  "re-entering_aco": { label: "Re-entering ACO", group: "Agreement" },
  basic_track: { label: "BASIC track", group: "Track" },
  basic_track_level: { label: "BASIC track level", group: "Track" },
  enhanced_track: { label: "ENHANCED track", group: "Track" },
  high_revenue_aco: { label: "High-revenue ACO", group: "Track" },
  low_revenue_aco: { label: "Low-revenue ACO", group: "Track" },
  adv_pay: { label: "Advance Payments", group: "Payment and investment programs" },
  aim: { label: "ACO Investment Model (AIM)", group: "Payment and investment programs" },
  aip: {
    label: "Advance Investment Payment (AIP)",
    group: "Payment and investment programs",
    note: "Roster flag only. Documented as unreliable; cross-checked against spend-plan data in a later step.",
  },
  pss: { label: "Prepaid Shared Savings (PSS)", group: "Payment and investment programs" },
  "snf_3-day_rule_waiver": { label: "SNF 3-day rule waiver", group: "Assignment and waivers" },
  prospective_assignment: { label: "Prospective assignment", group: "Assignment and waivers" },
  retrospective_assignment: { label: "Retrospective assignment", group: "Assignment and waivers" },
  pc_flex_agreement_status: { label: "PC Flex agreement", group: "Assignment and waivers" },
  aco_public_reporting_website: { label: "Public reporting website", group: "Public reporting" },
};

export const metaFor = (column: string): FieldMeta =>
  FIELD_META[column] ?? { label: column, group: "Other" };

export function trackLabel(track: "basic" | "enhanced" | "unknown", level: string | null): string {
  if (track === "enhanced") return "ENHANCED";
  if (track === "basic") return level ? `BASIC · ${level}` : "BASIC";
  return "Unknown";
}

/**
 * One line describing the evidence behind a capability's match count. Wording follows the evidence
 * class only: verified (an eligible research fact), indicative (CMS public data) and context only
 * (findings that did not qualify). With no verified support it says so rather than "hypothesis".
 */
export function opportunityEvidenceLabel(o: {
  supported: number;
  indicative: number;
  contextOnly: number;
}): string {
  const parts: string[] = [];
  if (o.supported > 0) parts.push(`${o.supported} with verified evidence`);
  else parts.push("No verified capability evidence");
  if (o.indicative > 0) parts.push(`${o.indicative} indicative (CMS data)`);
  if (o.contextOnly > 0) parts.push(`${o.contextOnly} context only`);
  return parts.join(" · ");
}
