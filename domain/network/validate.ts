import { sanitizeUrl } from "../people/sanitize";
import type { Origin } from "../people/types";
import {
  ASSOCIATION_TYPES,
  type AssociationType,
  EDGE_NOTE_MAX,
  type EdgeBasis,
  type EdgeKind,
  MIN_STRONG_NOTE_LENGTH,
  type NetworkProviderId,
  type Strength,
} from "./types";

export type EdgeInput = {
  aId: string;
  bId: string;
  kind: EdgeKind;
  strength?: Strength | undefined;
  associationType?: AssociationType | undefined;
  basis: EdgeBasis;
  provider: NetworkProviderId;
  evidenceUrl?: string | undefined;
  note?: string | undefined;
  /** Authorized reviewer who confirmed the tie (role checked by the mutation); required for `strong`. */
  confirmedBy?: string | undefined;
  /** Confirmation date; required for `strong`. */
  confirmedAt?: number | undefined;
};

export type EndpointFacts = { workspaceId: string; origin: Origin; suppressed: boolean };

/** Order-independent pair key: one edge row per unordered pair. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Edge identity (D45): kind plus the unordered pair, so `A-B` and `B-A` are one edge and a relationship and an
 * association between the same two people are two. The workspace is added by the table index. */
export const edgeKey = (kind: EdgeKind, a: string, b: string): string => `${kind}:${pairKey(a, b)}`;

const BASIS_FOR_PROVIDER: Record<NetworkProviderId, readonly EdgeBasis[]> = {
  manual: ["manual_assertion", "documented_public_source"],
  synthetic: ["synthetic_fixture"],
  valley: ["valley_connection"],
};

/**
 * Edge invariants (plan 2.2, D33, D37). Returns every violated rule; empty means valid. Pure: the
 * caller supplies endpoint facts it loaded within the workspace.
 */
export function validateEdge(
  e: EdgeInput,
  a: EndpointFacts | undefined,
  b: EndpointFacts | undefined,
  workspaceId: string,
): string[] {
  const errors: string[] = [];
  if (e.provider === "valley") errors.push("valley_not_configured");
  if (e.aId === e.bId) errors.push("self_edge");
  if (!a || !b || a.workspaceId !== workspaceId || b.workspaceId !== workspaceId) {
    errors.push("endpoint_not_in_workspace");
    return errors;
  }
  if (a.suppressed || b.suppressed) errors.push("endpoint_suppressed");
  if (!BASIS_FOR_PROVIDER[e.provider].includes(e.basis)) errors.push("basis_provider_mismatch");

  const synthetic = (x: EndpointFacts) => x.origin === "synthetic";
  if (e.provider === "synthetic" && !(synthetic(a) && synthetic(b)))
    errors.push("synthetic_edge_needs_synthetic_endpoints");
  if (e.provider !== "synthetic" && (synthetic(a) || synthetic(b)))
    errors.push("real_edge_touches_synthetic_person");

  if (e.note !== undefined && e.note.length > EDGE_NOTE_MAX) errors.push("note_too_long");
  const url = e.evidenceUrl === undefined ? null : sanitizeUrl(e.evidenceUrl);
  if (e.evidenceUrl !== undefined && url === null) errors.push("evidence_url_invalid");

  if (e.kind === "relationship") {
    if (!e.strength) errors.push("strength_required");
    if (e.associationType) errors.push("association_type_forbidden");
    if (e.strength === "strong") {
      // A strong tie needs all three: supporting evidence (URL or interaction note), a reviewer, and a date.
      // Evidence alone (a URL or a long note) never establishes it.
      const evidenced = !!url || (e.note?.trim().length ?? 0) >= MIN_STRONG_NOTE_LENGTH;
      if (!evidenced) errors.push("strong_needs_supporting_evidence");
      if (!e.confirmedBy || e.confirmedAt === undefined)
        errors.push("strong_needs_reviewer_confirmation");
    }
  } else {
    if (e.strength) errors.push("strength_forbidden");
    if (!e.associationType || !ASSOCIATION_TYPES.includes(e.associationType))
      errors.push("association_type_required");
    if (!url) errors.push("association_needs_evidence_url");
  }
  return errors;
}
