/**
 * V2 people domain vocabulary (D33, D36). This file is the single authority for the enumerations below:
 * the Convex validators in convex/lib/peopleValidators.ts are DERIVED from these arrays, so a value can
 * never exist in the database without existing here. Pure: no Convex, UI or provider imports.
 */

/** Where a record came from. `synthetic` is labelled test data and never mixes with real identities. */
export const ORIGINS = ["provider", "first_party", "manual", "synthetic"] as const;
export type Origin = (typeof ORIGINS)[number];

export const PROFESSIONAL_KINDS = ["external", "beacon_member"] as const;
export type ProfessionalKind = (typeof PROFESSIONAL_KINDS)[number];

export const ROLE_CATEGORIES = ["executive", "operational", "clinical", "other"] as const;
export type RoleCategory = (typeof ROLE_CATEGORIES)[number];

/**
 * Relationship of a person to the target ACO. DERIVED from verified claims on every evaluation
 * (eligibility.ts deriveRelationship) and never stored or taken from provider text, so it cannot drift.
 */
export const RELATIONSHIPS = ["aco_leadership", "aco_employee", "affiliated", "unclear"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

/**
 * identity: the person exists. role: the person holds a title (at their employer, anywhere).
 * affiliation: the person is connected to the ACO or an affiliated organization.
 * responsibility: a page ties the person to a role WITHIN the target ACO (for example the ACO's own
 * reporting page listing "ACO Executive"). Only `responsibility` can establish verified leadership.
 */
export const CLAIM_TYPES = ["identity", "role", "affiliation", "responsibility"] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

/** Source classification (sources.ts). `provider` = a profile aggregator such as LinkedIn; never fetched. */
export const SOURCE_KINDS = ["first_party", "official", "provider", "third_party"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/** Outcome of checking a claim's excerpt. `reviewer_confirmed` is a human assertion, not machine verification. */
export const VERIFICATIONS = [
  "verified",
  "reviewer_confirmed",
  "excerpt_not_found",
  "page_not_retrieved",
  "unsupported_format",
  "not_checked",
] as const;
export type Verification = (typeof VERIFICATIONS)[number];

export const REVIEW_STATES = ["unreviewed", "confirmed", "rejected"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

export const SUPPRESSION_KEY_KINDS = [
  "profile",
  "name_employer",
  "name_target",
  "name_keyed",
  "name_unkeyed",
] as const;
export type SuppressionKeyKind = (typeof SUPPRESSION_KEY_KINDS)[number];

export const RUN_PROVIDERS = ["sixtyfour_company_intelligence", "fixture"] as const;
export type RunProvider = (typeof RUN_PROVIDERS)[number];

export const RUN_STATUSES = [
  "queued",
  "running",
  "completed",
  "partial",
  "failed",
  "skipped_fresh",
  "skipped_budget",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** Limits shared by sanitization and (later) persistence. */
export const LIMITS = {
  name: 120,
  title: 200,
  organization: 200,
  relationshipLabel: 200,
  url: 500,
  excerpt: 280,
  note: 280,
  maxSourceUrls: 5,
  maxLeadsPerRun: 5,
} as const;

/** Evidence older than this no longer supports a current-role claim (D36c). */
export const EVIDENCE_MAX_AGE_MS = 365 * 24 * 3600 * 1000;

export const ELIGIBILITY_CLASSES = [
  "verified_leadership",
  "relevant_stakeholder",
  "candidate",
  "excluded",
] as const;
export type EligibilityClass = (typeof ELIGIBILITY_CLASSES)[number];
