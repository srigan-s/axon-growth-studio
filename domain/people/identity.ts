import { sha256Hex } from "../hash";
import { normalizeAcoId } from "../identity";
import { normalizeEmployer, normalizeName, parseName } from "./normalize";
import type { Origin, SuppressionKeyKind } from "./types";

/** Synthetic scenarios target ACO IDs that can never be real CMS IDs (real: A + 4 digits). */
export const SYNTHETIC_ACO_PREFIX = "SYN-";
export const isSyntheticAcoId = (acoId: string): boolean =>
  acoId.startsWith(SYNTHETIC_ACO_PREFIX) && normalizeAcoId(acoId) === null;

/**
 * Isolation rule (D33): synthetic people attach only to synthetic ACOs, and real-origin people
 * never attach to a synthetic ACO. One rule used by fixtures, tests and later mutations.
 */
export function originAllowedForTarget(origin: Origin, targetAcoId: string): boolean {
  return (origin === "synthetic") === isSyntheticAcoId(targetAcoId);
}

/** Conservative name compatibility: same family name AND given names equal, an alias, or an initial. */
export function namesCompatible(a: string, b: string): boolean {
  const x = parseName(a);
  const y = parseName(b);
  if (x.last === "" || x.last !== y.last) return false;
  if (x.first === "" || y.first === "") return false;
  if (x.first === y.first) return true;
  if (x.aliases.includes(y.first) || y.aliases.includes(x.first)) return true;
  if (x.first.length === 1) return y.first.startsWith(x.first);
  if (y.first.length === 1) return x.first.startsWith(y.first);
  return false;
}

export type ExistingPerson = {
  id: string;
  workspaceId: string;
  displayName: string;
  normalizedName: string;
  profileKey?: string;
  origin: Origin;
  /** Target ACO ids this person already has an affiliation to. */
  targetOrganizationIds: readonly string[];
  suppressed?: boolean;
};

export type IdentityCandidate = {
  workspaceId: string;
  displayName: string;
  profileKey?: string;
  targetOrganizationId: string;
  origin: Origin;
};

export type IdentityDecision =
  | { action: "merge"; personId: string; by: "profile_key" | "name_and_target" }
  | { action: "create"; reason: "no_match" | "profile_key_name_conflict"; conflictOf?: string };

/**
 * Deterministic, conservative identity resolution (D36b). Rules, in order:
 *  - Only same-workspace, non-suppressed people with the SAME origin class are considered
 *    (synthetic and real never merge).
 *  - Exact profile key AND compatible names: merge. Exact key with incompatible names: new person
 *    flagged as conflicting with the key holder (a wrong provider URL cannot attach evidence).
 *  - Equal normalized name AND an existing affiliation to the same target ACO: merge, unless both
 *    carry different profile keys (then they are different people).
 *  - Otherwise create. Name alone never merges across organizations.
 */
export function resolveIdentity(
  candidate: IdentityCandidate,
  existing: readonly ExistingPerson[],
): IdentityDecision {
  const pool = existing
    .filter(
      (p) =>
        p.workspaceId === candidate.workspaceId &&
        !p.suppressed &&
        (p.origin === "synthetic") === (candidate.origin === "synthetic"),
    )
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (candidate.profileKey) {
    const holder = pool.find((p) => p.profileKey === candidate.profileKey);
    if (holder) {
      return namesCompatible(candidate.displayName, holder.displayName)
        ? { action: "merge", personId: holder.id, by: "profile_key" }
        : { action: "create", reason: "profile_key_name_conflict", conflictOf: holder.id };
    }
  }
  const name = normalizeName(candidate.displayName);
  if (name !== "") {
    const same = pool.find(
      (p) =>
        p.normalizedName === name &&
        p.targetOrganizationIds.includes(candidate.targetOrganizationId) &&
        !(p.profileKey && candidate.profileKey && p.profileKey !== candidate.profileKey),
    );
    if (same) return { action: "merge", personId: same.id, by: "name_and_target" };
  }
  return { action: "create", reason: "no_match" };
}

export type SuppressionKey = { keyKind: SuppressionKeyKind; keyHash: string };

/** Hashed suppression keys for a person (SHA-256; raw names are not stored in `suppressions`). */
export async function suppressionKeys(input: {
  profileKey?: string | null;
  displayName: string;
  employer?: string | null;
  /** A target ACO: blocks the same name at this ACO whatever employer text a provider returns. */
  targetOrganizationId?: string | null;
}): Promise<SuppressionKey[]> {
  const keys: SuppressionKey[] = [];
  if (input.profileKey) {
    keys.push({ keyKind: "profile", keyHash: await sha256Hex(`profile|${input.profileKey}`) });
  }
  const name = normalizeName(input.displayName);
  const employer = normalizeEmployer(input.employer ?? "");
  if (name !== "" && employer !== "") {
    keys.push({ keyKind: "name_employer", keyHash: await sha256Hex(`name|${name}|${employer}`) });
  }
  if (name !== "" && input.targetOrganizationId) {
    keys.push({
      keyKind: "name_target",
      keyHash: await sha256Hex(`name|${name}|target|${input.targetOrganizationId}`),
    });
  }
  return keys;
}

/**
 * A name-only key, recorded when a person is deleted or suppressed and used ONLY to screen manual entry
 * (Beacon members, intermediaries). `keyed` says whether the removed person had a profile link. Discovery
 * never uses it, so it cannot suppress unrelated people with the same name at provider results.
 */
export async function nameOnlyKey(displayName: string, keyed: boolean): Promise<SuppressionKey> {
  return {
    keyKind: keyed ? "name_keyed" : "name_unkeyed",
    keyHash: await sha256Hex(
      `namekey|${normalizeName(displayName)}|${keyed ? "keyed" : "unkeyed"}`,
    ),
  };
}

export const isSuppressed = (
  keys: readonly SuppressionKey[],
  stored: ReadonlySet<string>,
): boolean => keys.some((k) => stored.has(`${k.keyKind}:${k.keyHash}`));
