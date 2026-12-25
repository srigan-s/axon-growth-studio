import type { RoleCategory } from "./types";

/**
 * Title to role category (deterministic registry; the model never classifies). Order matters:
 * non-decision roles first so "Executive Assistant" is never read as executive, then top
 * executives, clinical, operational. Unknown titles are `other` and cannot become eligible
 * unless they match the Beacon-relevant function registry.
 */
const OTHER = [
  /\b(assistant|coordinator|intern|receptionist|secretary|administrative)\b/i,
  /\b(compliance|privacy|legal|counsel|human resources|hr)\b/i,
];
const EXECUTIVE = [
  /\bchief executive\b/i,
  /\bceo\b/i,
  /(?<!vice )\bpresident\b/i,
  /\bexecutive director\b/i,
  /\baco executive\b/i,
  /\bmanaging director\b/i,
];
const CLINICAL = [
  /\bmedical (director|officer)\b/i,
  /\bchief (medical|clinical|quality|nursing)\b/i,
  /\bcmo\b/i,
  /\bquality (assurance|improvement)\b/i,
  /\bclinical (quality|director|officer|integration)\b/i,
  /\bphysician (lead|champion|advisor)\b/i,
];
const OPERATIONAL = [
  /\bchief operating\b/i,
  /\bcoo\b/i,
  /\bpopulation health\b/i,
  /\bcare (management|coordination)\b/i,
  /\bvalue[- ]based\b/i,
  /\baco operations\b/i,
  /\boperations\b/i,
  /\bnetwork (management|development|director)\b/i,
  /\b(performance|analytics|data|reporting)\b/i,
  /\bcontracting\b/i,
];

/** Functions Beacon sells into (spec P0). A `relevant_stakeholder` needs one of these or an operational/clinical category. */
const BEACON_RELEVANT = [
  /\bpopulation health\b/i,
  /\bvalue[- ]based\b/i,
  /\bcare (management|coordination)\b/i,
  /\bquality\b/i,
  /\b(performance|analytics)\b/i,
  /\baco (operations|executive)\b/i,
  /\bnetwork\b/i,
  /\bmedical (director|officer)\b/i,
  /\bchief (medical|clinical|operating|executive)\b/i,
];

const any = (patterns: readonly RegExp[], s: string): boolean => patterns.some((p) => p.test(s));

export function classifyRole(title: string): RoleCategory {
  if (any(OTHER, title)) return "other";
  if (any(EXECUTIVE, title)) return "executive";
  if (any(CLINICAL, title)) return "clinical";
  if (any(OPERATIONAL, title)) return "operational";
  return "other";
}

export function isBeaconRelevantFunction(title: string): boolean {
  return !any(OTHER, title) && any(BEACON_RELEVANT, title);
}
