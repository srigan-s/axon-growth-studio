import type { RoleCategory } from "../people/types";
import type { IntroPath, PathClass, TargetRelevance } from "./paths";
import type { AssociationType, EdgeBasis, EdgeKind, NetworkProviderId, Strength } from "./types";

/**
 * The shape the Introductions UI reads, produced from `derivePaths` output by one function so the signed-in
 * workspace and the fixture preview present the same ranked paths the same way. Names come from the
 * caller; nothing here ranks, scores or reads a database.
 */
export type PathEdgeView = {
  edgeId: string;
  kind: EdgeKind;
  fromName: string;
  toName: string;
  strength: Strength | null;
  associationType: AssociationType | null;
  provider: NetworkProviderId;
  basis: EdgeBasis;
  evidenceUrl: string | null;
  note: string | null;
  lastConfirmedAt: number;
  /** A reviewer confirmed this tie (a strong tie always has one). */
  confirmed: boolean;
};

/** A recorded connection, listed independently of whether it forms an introduction path. */
export type ConnectionView = PathEdgeView & { fromId: string; toId: string };

export type PersonLabelInput = {
  id: string;
  name: string;
  descriptor?: string | null | undefined;
  addedAt: number;
};

/**
 * Display labels that tell same-name people apart without ever merging them: the name, then the
 * descriptor when there is one; labels that still collide get the date the person was added, and then a
 * short id suffix. Deterministic for any input order.
 */
export function labelPeople(people: PersonLabelInput[]): Map<string, string> {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const level = (p: PersonLabelInput, n: 0 | 1 | 2): string => {
    const base = p.descriptor ? `${p.name} (${p.descriptor})` : p.name;
    return n === 0
      ? base
      : n === 1
        ? `${base} · added ${day(p.addedAt)}`
        : `${base} · added ${day(p.addedAt)} · #${p.id.slice(-4)}`;
  };
  const out = new Map<string, string>();
  const settle = (group: PersonLabelInput[], n: 0 | 1 | 2) => {
    const byLabel = new Map<string, PersonLabelInput[]>();
    for (const p of group) byLabel.set(level(p, n), [...(byLabel.get(level(p, n)) ?? []), p]);
    for (const [label, same] of byLabel) {
      if (same.length === 1 || n === 2) for (const p of same) out.set(p.id, label);
      else settle(same, (n + 1) as 1 | 2);
    }
  };
  // Only a group that shares a name needs more than the plain name.
  const byName = new Map<string, PersonLabelInput[]>();
  for (const p of people) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  for (const group of byName.values()) {
    if (group.length === 1) out.set(group[0]?.id as string, level(group[0] as PersonLabelInput, 0));
    else settle(group, 0);
  }
  return out;
}

export type PathView = {
  pathKey: string;
  class: PathClass;
  memberName: string;
  intermediaryName: string | null;
  targetName: string;
  targetTitle: string;
  targetId: string;
  relevance: TargetRelevance;
  roleCategory: RoleCategory;
  weakest: Strength;
  hops: number;
  stale: boolean;
  oldestConfirmedAt: number;
  edges: PathEdgeView[];
};

export type PathCounts = { direct: number; oneIntermediary: number; potential: number };

export const countPaths = (paths: { class: PathClass }[]): PathCounts => ({
  direct: paths.filter((p) => p.class === "direct").length,
  oneIntermediary: paths.filter((p) => p.class === "one_intermediary").length,
  potential: paths.filter((p) => p.class === "potential").length,
});

export function presentPaths(
  paths: IntroPath[],
  names: { person: (id: string) => string | null; targetTitle: (id: string) => string },
): PathView[] {
  const name = (id: string) => names.person(id) ?? "Unknown person";
  return paths.map((p) => ({
    pathKey: p.pathKey,
    class: p.class,
    memberName: name(p.memberId),
    intermediaryName: p.intermediaryId === null ? null : name(p.intermediaryId),
    targetName: name(p.targetId),
    targetTitle: names.targetTitle(p.targetId),
    targetId: p.targetId,
    relevance: p.relevance,
    roleCategory: p.roleCategory,
    weakest: p.weakest,
    hops: p.hops,
    stale: p.stale,
    oldestConfirmedAt: p.oldestConfirmedAt,
    edges: p.edges.map((e) => ({
      edgeId: e.id,
      kind: e.kind,
      fromName: name(e.aId),
      toName: name(e.bId),
      strength: e.strength ?? null,
      associationType: e.associationType ?? null,
      provider: e.provider,
      basis: e.basis,
      evidenceUrl: e.evidenceUrl ?? null,
      note: e.note ?? null,
      lastConfirmedAt: e.lastConfirmedAt,
      confirmed: e.confirmedBy !== undefined,
    })),
  }));
}
