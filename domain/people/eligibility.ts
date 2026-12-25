import { classifyRole, isBeaconRelevantFunction } from "./roles";
import {
  type ClaimType,
  type EligibilityClass,
  EVIDENCE_MAX_AGE_MS,
  type Relationship,
  type ReviewState,
  type SourceKind,
  type Verification,
} from "./types";

/** Deterministic evidence eligibility (plan 2.4, D36). Provider confidence and model labels are not inputs. */

export type ClaimInput = {
  claimType: ClaimType;
  sourceKind: SourceKind;
  verification: Verification;
  url: string;
  checkedAt: number;
  /** Required for `reviewer_confirmed`; a confirmation without actor and time is not accepted. */
  confirmedBy?: string;
  confirmedAt?: number;
};

export type AffiliationInput = {
  title: string;
  reviewState: ReviewState;
  hasProfileKey: boolean;
  suppressed: boolean;
  /** True while an identity conflict (profile key matched with incompatible names) is unresolved. */
  identityConflictUnresolved: boolean;
  claims: readonly ClaimInput[];
};

/** A claim supports anything only when machine-verified on a fetchable source, or confirmed by a named reviewer with a URL. */
export function isUsableClaim(c: ClaimInput): boolean {
  if (c.verification === "verified") return c.sourceKind !== "provider";
  if (c.verification === "reviewer_confirmed") {
    return !!c.confirmedBy && typeof c.confirmedAt === "number" && /^https:\/\//.test(c.url);
  }
  return false;
}

const authoritative = (c: ClaimInput) =>
  c.sourceKind === "first_party" || c.sourceKind === "official";
const isFresh = (c: ClaimInput, now: number) => now - c.checkedAt <= EVIDENCE_MAX_AGE_MS;

/**
 * Relationship to the ACO derived from claims only (never from provider text):
 * a first-party/official `responsibility` claim gives `aco_leadership`; a first-party/official
 * `affiliation` claim gives `aco_employee`; any other usable affiliation claim gives `affiliated`.
 */
export function deriveRelationship(
  claims: readonly ClaimInput[],
  now: number,
  opts: { requireFresh: boolean },
): Relationship {
  const live = claims.filter((c) => isUsableClaim(c) && (!opts.requireFresh || isFresh(c, now)));
  if (live.some((c) => authoritative(c) && c.claimType === "responsibility"))
    return "aco_leadership";
  if (live.some((c) => authoritative(c) && c.claimType === "affiliation")) return "aco_employee";
  if (live.some((c) => c.claimType === "affiliation" || c.claimType === "responsibility"))
    return "affiliated";
  return "unclear";
}

export type Eligibility = { class: EligibilityClass; reasons: string[] };

export function classifyEligibility(a: AffiliationInput, now: number): Eligibility {
  const category = classifyRole(a.title);
  const relevantFunction =
    category === "operational" || category === "clinical" || isBeaconRelevantFunction(a.title);
  if (a.suppressed) return { class: "excluded", reasons: ["suppressed"] };
  if (a.reviewState === "rejected") return { class: "excluded", reasons: ["rejected_by_reviewer"] };
  if (category === "other" && !relevantFunction)
    return { class: "excluded", reasons: ["role_not_relevant"] };
  if (a.identityConflictUnresolved)
    return { class: "candidate", reasons: ["identity_conflict_unresolved"] };

  const freshRel = deriveRelationship(a.claims, now, { requireFresh: true });
  const freshRole = a.claims.some(
    (c) =>
      isUsableClaim(c) &&
      isFresh(c, now) &&
      authoritative(c) &&
      (c.claimType === "role" || c.claimType === "responsibility"),
  );
  if (
    category !== "other" &&
    (freshRel === "aco_leadership" || freshRel === "aco_employee") &&
    freshRole
  ) {
    return { class: "verified_leadership", reasons: [`relationship:${freshRel}`] };
  }

  // Stakeholder needs CURRENT evidence too (D36c): stale evidence alone establishes nothing. The claims stay
  // attached as history; the person is a candidate until a source is re-verified or a reviewer re-confirms.
  const roleClaim = a.claims.some(
    (c) =>
      isUsableClaim(c) &&
      isFresh(c, now) &&
      (c.claimType === "role" || c.claimType === "responsibility"),
  );
  const identityCredible =
    a.hasProfileKey ||
    a.claims.some((c) => isUsableClaim(c) && isFresh(c, now) && authoritative(c));
  if (freshRel !== "unclear" && roleClaim && identityCredible && relevantFunction) {
    return { class: "relevant_stakeholder", reasons: ["documented_connection"] };
  }
  const hadUsable = a.claims.some((c) => isUsableClaim(c));
  const anyFresh = a.claims.some((c) => isUsableClaim(c) && isFresh(c, now));
  if (hadUsable && !anyFresh) {
    return { class: "candidate", reasons: ["evidence_stale_reverification_required"] };
  }
  return { class: "candidate", reasons: ["unverified_or_provider_only"] };
}

/** Candidates are shown but never counted, ranked as decision-makers or used for introduction paths. */
export const isCountable = (c: EligibilityClass): boolean =>
  c === "verified_leadership" || c === "relevant_stakeholder";
