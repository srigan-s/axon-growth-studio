import type { RoleCategory } from "../people/types";
import {
  ASSOCIATION_TYPES,
  type AssociationType,
  type EdgeBasis,
  type EdgeKind,
  MIN_STRONG_NOTE_LENGTH,
  type NetworkProviderId,
  STRENGTHS,
  type Strength,
} from "./types";
import { edgeKey, pairKey } from "./validate";

/**
 * Introduction paths (plan 2.8, D37, D45). Pure and deterministic: the caller loads a bounded set of edges
 * through the workspace indexes and passes eligible targets; nothing here reads a database, recurses or
 * scores with a formula. Path classes: `direct`, `one_intermediary`, and `potential` (a documented
 * association, which is NOT evidence of a relationship).
 */
export const CAPS = { edgesPerMember: 500, edgesPerTarget: 200, targets: 20, members: 50 } as const;
/** Edges last confirmed more than 18 months ago are stale and sort after fresh ones. */
export const STALE_EDGE_MS = 548 * 24 * 3600 * 1000;

export type PathEdge = {
  id: string;
  aId: string;
  bId: string;
  kind: EdgeKind;
  strength?: Strength | undefined;
  associationType?: AssociationType | undefined;
  basis: EdgeBasis;
  provider: NetworkProviderId;
  evidenceUrl?: string | undefined;
  note?: string | undefined;
  confirmedBy?: string | undefined;
  lastConfirmedAt: number;
  endedAt?: number | undefined;
};

export type TargetRelevance = "verified_leadership" | "relevant_stakeholder";
export type PathTarget = { id: string; relevance: TargetRelevance; roleCategory: RoleCategory };

export type PathClass = "direct" | "one_intermediary" | "potential";
export type IntroPath = {
  pathKey: string;
  class: PathClass;
  memberId: string;
  intermediaryId: string | null;
  targetId: string;
  /** Relationship edges first, then the association edge for a potential path. Carries provenance. */
  edges: PathEdge[];
  /** Weakest relationship strength on the path (for a potential path, the member-to-intermediary tie). */
  weakest: Strength;
  hops: number;
  relevance: TargetRelevance;
  roleCategory: RoleCategory;
  oldestConfirmedAt: number;
  stale: boolean;
};

const STRENGTH_RANK: Record<Strength, number> = { strong: 3, established: 2, connected: 1 };
const CLASS_RANK: Record<PathClass, number> = { direct: 0, one_intermediary: 0, potential: 1 };
const RELEVANCE_RANK: Record<TargetRelevance, number> = {
  verified_leadership: 0,
  relevant_stakeholder: 1,
};
const ROLE_RANK: Record<RoleCategory, number> = {
  executive: 0,
  operational: 1,
  clinical: 2,
  other: 3,
};

const isActive = (e: PathEdge) => e.endedAt === undefined;

/** A relationship counts only with a known strength; `strong` also needs a reviewer and supporting evidence. */
export function supportedRelationship(e: PathEdge): boolean {
  if (e.kind !== "relationship" || !e.strength || !STRENGTHS.includes(e.strength)) return false;
  if (e.associationType) return false;
  if (e.strength !== "strong") return true;
  const evidenced = !!e.evidenceUrl || (e.note?.trim().length ?? 0) >= MIN_STRONG_NOTE_LENGTH;
  return evidenced && !!e.confirmedBy;
}

/** An association counts only with an allowed type and an evidence URL; weak ties are not representable. */
export function supportedAssociation(e: PathEdge): boolean {
  return (
    e.kind === "association" &&
    !!e.associationType &&
    ASSOCIATION_TYPES.includes(e.associationType) &&
    !!e.evidenceUrl &&
    !e.strength
  );
}

/** One edge per kind and unordered pair: duplicates (which the write path prevents) keep the newest. */
function dedupe(edges: readonly PathEdge[]): PathEdge[] {
  const best = new Map<string, PathEdge>();
  for (const e of edges) {
    if (!isActive(e)) continue;
    const k = edgeKey(e.kind, e.aId, e.bId);
    const cur = best.get(k);
    if (
      !cur ||
      e.lastConfirmedAt > cur.lastConfirmedAt ||
      (e.lastConfirmedAt === cur.lastConfirmedAt && e.id < cur.id)
    ) {
      best.set(k, e);
    }
  }
  return [...best.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const other = (e: PathEdge, id: string) => (e.aId === id ? e.bId : e.aId);
const minStrength = (...s: Strength[]): Strength =>
  s.reduce((a, b) => (STRENGTH_RANK[b] < STRENGTH_RANK[a] ? b : a));

export function derivePaths(input: {
  members: readonly string[];
  targets: readonly PathTarget[];
  edges: readonly PathEdge[];
  /** Suppressed, identity-conflicted or otherwise unusable people: no path may touch them. */
  excluded: ReadonlySet<string>;
  now: number;
}): IntroPath[] {
  const memberSet = new Set(input.members);
  const live = dedupe(input.edges).filter(
    (e) => !input.excluded.has(e.aId) && !input.excluded.has(e.bId),
  );
  const rel = new Map<string, PathEdge>(); // supported relationship by unordered pair
  const assoc = new Map<string, PathEdge>();
  const relAdj = new Map<string, PathEdge[]>();
  for (const e of live) {
    if (e.aId === e.bId) continue;
    const pair = pairKey(e.aId, e.bId);
    if (supportedRelationship(e)) {
      rel.set(pair, e);
      for (const id of [e.aId, e.bId]) relAdj.set(id, [...(relAdj.get(id) ?? []), e]);
    } else if (supportedAssociation(e)) {
      assoc.set(pairKey(e.aId, e.bId), e);
    }
  }
  const paths: IntroPath[] = [];
  const push = (
    cls: PathClass,
    memberId: string,
    intermediaryId: string | null,
    t: PathTarget,
    edges: PathEdge[],
    weakest: Strength,
  ) => {
    const oldest = Math.min(...edges.map((e) => e.lastConfirmedAt));
    paths.push({
      pathKey: `${memberId}|${intermediaryId ?? ""}|${t.id}`,
      class: cls,
      memberId,
      intermediaryId,
      targetId: t.id,
      edges,
      weakest,
      hops: intermediaryId === null ? 0 : 1,
      relevance: t.relevance,
      roleCategory: t.roleCategory,
      oldestConfirmedAt: oldest,
      stale: input.now - oldest > STALE_EDGE_MS,
    });
  };
  const members = [...memberSet].filter((m) => !input.excluded.has(m)).sort();
  for (const t of input.targets) {
    if (input.excluded.has(t.id) || memberSet.has(t.id)) continue;
    for (const m of members) {
      const direct = rel.get(pairKey(m, t.id));
      if (direct?.strength) push("direct", m, null, t, [direct], direct.strength);
      for (const e1 of relAdj.get(m) ?? []) {
        const x = other(e1, m);
        // The intermediary is external: never the member, the target or another Beacon member.
        if (x === m || x === t.id || memberSet.has(x) || input.excluded.has(x) || !e1.strength)
          continue;
        const e2 = rel.get(pairKey(x, t.id));
        if (e2?.strength) {
          push("one_intermediary", m, x, t, [e1, e2], minStrength(e1.strength, e2.strength));
          continue;
        }
        // A supported relationship between the pair is handled above, so an association is only offered
        // for a pair that has none (D45): never the same pair twice.
        const a = assoc.get(pairKey(x, t.id));
        if (a) push("potential", m, x, t, [e1, a], e1.strength);
      }
    }
  }
  return paths.sort(comparePaths);
}

/** Lexicographic, total and input-order independent. No numeric relationship score. */
export function comparePaths(a: IntroPath, b: IntroPath): number {
  return (
    CLASS_RANK[a.class] - CLASS_RANK[b.class] ||
    STRENGTH_RANK[b.weakest] - STRENGTH_RANK[a.weakest] ||
    a.hops - b.hops ||
    RELEVANCE_RANK[a.relevance] - RELEVANCE_RANK[b.relevance] ||
    ROLE_RANK[a.roleCategory] - ROLE_RANK[b.roleCategory] ||
    Number(a.stale) - Number(b.stale) ||
    b.oldestConfirmedAt - a.oldestConfirmedAt ||
    (a.pathKey < b.pathKey ? -1 : a.pathKey > b.pathKey ? 1 : 0)
  );
}
