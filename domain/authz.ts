/** Roles are additive (D17). Admin does not imply analyst or reviewer. */
export const ROLES = ["admin", "analyst", "reviewer"] as const;
export type Role = (typeof ROLES)[number];

export function hasAnyRole(held: readonly Role[], required: readonly Role[]): boolean {
  return required.some((role) => held.includes(role));
}

export function normalizeRoles(roles: readonly string[]): Role[] {
  const known = new Set<string>(ROLES);
  const unique = new Set(roles.filter((role) => known.has(role)));
  return ROLES.filter((role) => unique.has(role));
}
