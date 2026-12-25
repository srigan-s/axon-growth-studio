/**
 * Approved roster allow-list (DATA_SOURCES "Proposed roster field allow-list", approved for Phase 1B.1).
 * 21 retained columns; 11 excluded columns are discarded at parse time and never stored or logged.
 */
export const ROSTER_RETAINED_COLUMNS = [
  "aco_id",
  "aco_name",
  "aco_service_area",
  "agreement_period_num",
  "initial_start_date",
  "current_start_date",
  "re-entering_aco",
  "basic_track",
  "basic_track_level",
  "enhanced_track",
  "high_revenue_aco",
  "low_revenue_aco",
  "adv_pay",
  "aim",
  "aip",
  "pss",
  "snf_3-day_rule_waiver",
  "prospective_assignment",
  "retrospective_assignment",
  "aco_public_reporting_website",
  "pc_flex_agreement_status",
] as const;

export const ROSTER_EXCLUDED_COLUMNS = [
  "aco_address",
  "aco_exec_name",
  "aco_exec_email",
  "aco_exec_phone",
  "aco_public_name",
  "aco_public_email",
  "aco_public_phone",
  "aco_compliance_contact_name",
  "aco_medical_director_name",
  "lat",
  "long",
] as const;

export type RosterColumn = (typeof ROSTER_RETAINED_COLUMNS)[number];

export const ROSTER_FLAG_COLUMNS = [
  "re-entering_aco",
  "basic_track",
  "enhanced_track",
  "high_revenue_aco",
  "low_revenue_aco",
  "adv_pay",
  "aim",
  "aip",
  "pss",
  "snf_3-day_rule_waiver",
  "prospective_assignment",
  "retrospective_assignment",
  "pc_flex_agreement_status",
] as const satisfies readonly RosterColumn[];

export const ROSTER_DATASET_KEY = "mssp_roster";
/** Bump when the retained-column contract or parsing rules change. */
export const ROSTER_PARSER_VERSION = "mssp_roster/2026-v1";
