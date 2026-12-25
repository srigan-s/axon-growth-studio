export const EDGE_KINDS = ["relationship", "association"] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];
export const STRENGTHS = ["strong", "established", "connected"] as const;
export type Strength = (typeof STRENGTHS)[number];
/** Weak ties (industry membership, shared university) are deliberately not representable. */
export const ASSOCIATION_TYPES = [
  "shared_current_employer",
  "board_service",
  "documented_collaboration",
] as const;
export type AssociationType = (typeof ASSOCIATION_TYPES)[number];
export const EDGE_BASES = [
  "manual_assertion",
  "valley_connection",
  "documented_public_source",
  "synthetic_fixture",
] as const;
export type EdgeBasis = (typeof EDGE_BASES)[number];
export const NETWORK_PROVIDERS = ["manual", "synthetic", "valley"] as const;
export type NetworkProviderId = (typeof NETWORK_PROVIDERS)[number];

export const MIN_STRONG_NOTE_LENGTH = 20;
export const EDGE_NOTE_MAX = 280;
