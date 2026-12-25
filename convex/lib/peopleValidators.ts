import { type Validator, v } from "convex/values";
import {
  ASSOCIATION_TYPES,
  EDGE_BASES,
  EDGE_KINDS,
  NETWORK_PROVIDERS,
  STRENGTHS,
} from "../../domain/network/types";
import {
  CLAIM_TYPES,
  ORIGINS,
  PROFESSIONAL_KINDS,
  REVIEW_STATES,
  ROLE_CATEGORIES,
  RUN_PROVIDERS,
  RUN_STATUSES,
  SOURCE_KINDS,
  SUPPRESSION_KEY_KINDS,
  VERIFICATIONS,
} from "../../domain/people/types";

/** Builds a union validator from a domain enumeration, so the domain array is the only definition. */
function literals<T extends string>(values: readonly T[]): Validator<T> {
  const members = values.map((x) => v.literal(x));
  return v.union(
    ...(members as [(typeof members)[0], (typeof members)[0]]),
  ) as unknown as Validator<T>;
}

export const originV = literals(ORIGINS);
export const professionalKindV = literals(PROFESSIONAL_KINDS);
export const roleCategoryV = literals(ROLE_CATEGORIES);
export const claimTypeV = literals(CLAIM_TYPES);
export const sourceKindV = literals(SOURCE_KINDS);
export const verificationV = literals(VERIFICATIONS);
export const reviewStateV = literals(REVIEW_STATES);
export const runProviderV = literals(RUN_PROVIDERS);
export const runStatusV = literals(RUN_STATUSES);
export const suppressionKeyKindV = literals(SUPPRESSION_KEY_KINDS);
export const edgeKindV = literals(EDGE_KINDS);
export const strengthV = literals(STRENGTHS);
export const associationTypeV = literals(ASSOCIATION_TYPES);
export const edgeBasisV = literals(EDGE_BASES);
export const networkProviderV = literals(NETWORK_PROVIDERS);
