import { derivePaths, type PathEdge } from "../../domain/network/paths";
import { countPaths, presentPaths } from "../../domain/network/present";
import {
  SYNTHETIC_EDGES,
  SYNTHETIC_PEOPLE,
  SYNTHETIC_TARGETS,
  syntheticTargetEligibility,
} from "../../domain/network/synthetic";
import { classifyRole } from "../../domain/people/roles";
import type { IntrosViewData } from "./introsView";

/**
 * The fixture preview's introductions: the labelled synthetic scenario run through the same `derivePaths`,
 * `presentPaths` and `countPaths` the backend uses. Nothing is stored; it is never a real relationship.
 */
export type IntrosPreviewVariant =
  | "full"
  | "empty"
  | "nopaths"
  | "truncated"
  | "stale"
  /** A real (non-synthetic) ACO with nothing recorded yet: shows the editing controls with no invented people. */
  | "realempty";

const DAY = 86_400_000;

export function syntheticIntros(variant: IntrosPreviewVariant, now: number): IntrosViewData {
  if (variant === "realempty") {
    return {
      synthetic: false,
      valley: "not_configured",
      truncated: false,
      truncatedReasons: [],
      memberCount: 0,
      eligibleTargetCount: 0,
      counts: { direct: 0, oneIntermediary: 0, potential: 0 },
      paths: [],
      network: { members: [], people: [], truncated: false },
      connections: { items: [], total: 0, truncated: false, truncatedReasons: [] },
      now,
    };
  }
  const base: Omit<IntrosViewData, "memberCount" | "eligibleTargetCount" | "counts" | "paths"> = {
    synthetic: true,
    valley: "not_configured",
    truncated: variant === "truncated",
    truncatedReasons: variant === "truncated" ? ["target_edges:T-exec", "members"] : [],
    network: null,
    connections: null,
    now,
  };
  const people = SYNTHETIC_PEOPLE;
  const members = variant === "empty" ? [] : people.filter((p) => p.kind === "beacon_member");
  const targets = SYNTHETIC_TARGETS.flatMap((t) => {
    const e = syntheticTargetEligibility(t, now);
    return e.class === "verified_leadership" || e.class === "relevant_stakeholder"
      ? [{ ...t, relevance: e.class }]
      : [];
  });
  const edges: PathEdge[] =
    variant === "empty" || variant === "nopaths"
      ? []
      : SYNTHETIC_EDGES.map((e, i) => {
          const stale = variant === "stale" && e.a === "BM-1" && e.b === "T-exec";
          return {
            id: `preview-edge-${i + 1}`,
            aId: e.a,
            bId: e.b,
            kind: e.kind,
            ...(e.strength ? { strength: e.strength } : {}),
            ...(e.associationType ? { associationType: e.associationType } : {}),
            basis: "synthetic_fixture",
            provider: "synthetic",
            ...(e.evidenceUrl ? { evidenceUrl: e.evidenceUrl } : {}),
            ...(e.note ? { note: e.note } : {}),
            ...(e.confirmed ? { confirmedBy: "synthetic-fixture" } : {}),
            lastConfirmedAt: now - (stale ? 600 : 21) * DAY,
          };
        });
  const derived = derivePaths({
    members: members.map((m) => m.id),
    targets: targets.map((t) => ({
      id: t.personId,
      relevance: t.relevance,
      roleCategory: classifyRole(t.title),
    })),
    edges,
    excluded: new Set(),
    now,
  });
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const titleOf = new Map(SYNTHETIC_TARGETS.map((t) => [t.personId, t.title]));
  const paths = presentPaths(derived, {
    person: (id) => nameOf.get(id) ?? null,
    targetTitle: (id) => titleOf.get(id) ?? "",
  });
  const person = (id: string, name: string) => ({
    id,
    name,
    label: name,
    descriptor: null,
    addedAt: now - 30 * DAY,
  });
  const network = {
    members: members.map((m) => ({ ...person(m.id, m.name), profileUrl: null })),
    people: people
      .filter((p) => p.kind === "external")
      .map((p) => ({ ...person(p.id, p.name), intermediary: !titleOf.has(p.id) })),
    truncated: false,
  };
  const items = edges.map((e) => ({
    edgeId: e.id,
    kind: e.kind,
    fromId: e.aId,
    toId: e.bId,
    fromName: nameOf.get(e.aId) ?? "Unknown person",
    toName: nameOf.get(e.bId) ?? "Unknown person",
    strength: e.strength ?? null,
    associationType: e.associationType ?? null,
    provider: e.provider,
    basis: e.basis,
    evidenceUrl: e.evidenceUrl ?? null,
    note: e.note ?? null,
    lastConfirmedAt: e.lastConfirmedAt,
    confirmed: e.confirmedBy !== undefined,
  }));
  return {
    ...base,
    network,
    connections: { items, total: items.length, truncated: false, truncatedReasons: [] },
    memberCount: members.length,
    eligibleTargetCount: targets.length,
    counts: countPaths(paths),
    paths,
  };
}
