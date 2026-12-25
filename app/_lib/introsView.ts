import type { PathClass } from "../../domain/network/paths";
import { STALE_EDGE_MS } from "../../domain/network/paths";
import type {
  ConnectionView,
  PathCounts,
  PathEdgeView,
  PathView,
} from "../../domain/network/present";
import type {
  AssociationType,
  EdgeBasis,
  NetworkProviderId,
  Strength,
} from "../../domain/network/types";

/**
 * Typed contract between the Introductions section and its data. The signed-in workspace fills it from
 * `network.listPathsForOrganization` and `network.listNetworkPeople`; the fixture preview fills it from the
 * same domain functions (`derivePaths`, `presentPaths`, `countPaths`). Nothing here ranks or recomputes a
 * path: the order, the class and the counts arrive from the shared domain logic and are only described.
 */
export type { ConnectionView, PathCounts, PathEdgeView, PathView };

/** `label` tells same-name people apart (descriptor, then date added); `name` is the plain name. */
export type NetworkPerson = {
  id: string;
  name: string;
  label: string;
  descriptor: string | null;
  addedAt: number;
  intermediary?: boolean;
};

/** A known person with the same name, offered instead of silently creating a lookalike. */
export type SimilarPerson = {
  id: string;
  name: string;
  descriptor: string | null;
  role: "beacon_member" | "intermediary";
  addedAt: number;
  hasProfileLink: boolean;
  connections: number;
};
export type MemberView = NetworkPerson & { profileUrl: string | null };

export type IntrosViewData = {
  /** A synthetic ACO (`SYN-*`): only the labelled synthetic scenario is used. */
  synthetic: boolean;
  valley: "not_configured" | "available";
  memberCount: number;
  eligibleTargetCount: number;
  counts: PathCounts;
  paths: PathView[];
  truncated: boolean;
  truncatedReasons: string[];
  /** People the controls can pick from. Null where editing is not available (the fixture preview). */
  network: { members: MemberView[]; people: NetworkPerson[]; truncated: boolean } | null;
  /** Every recorded connection of this data class, from `network.listConnections` (null: not loaded). */
  connections: {
    items: ConnectionView[];
    total: number;
    truncated: boolean;
    truncatedReasons: string[];
  } | null;
  now: number;
};

// ---------------------------------------------------------------- labels

export const CLASS_LABEL: Record<PathClass, string> = {
  direct: "Direct",
  one_intermediary: "Through one person",
  potential: "Potential introduction",
};

export const STRENGTH_LABEL: Record<Strength, string> = {
  strong: "Strong",
  established: "Established",
  connected: "Connected",
};

export const STRENGTH_HELP: Record<Strength, string> = {
  strong: "Worked closely together. Needs a note or source and a reviewer's confirmation.",
  established: "A known professional relationship.",
  connected: "Acquainted or in touch.",
};

export const ASSOCIATION_LABEL: Record<AssociationType, string> = {
  shared_current_employer: "shared current employer",
  board_service: "board service together",
  documented_collaboration: "documented collaboration",
};

export const PROVENANCE_LABEL = (provider: NetworkProviderId, basis: EdgeBasis): string =>
  provider === "synthetic"
    ? "Synthetic fixture"
    : provider === "valley"
      ? "Valley"
      : basis === "documented_public_source"
        ? "Entered by a team member, from a public source"
        : "Entered by a team member";

const REASON_TEXT: Record<string, string> = {
  affiliations: "some people at this ACO were not checked",
  targets: "only the first 20 eligible decision-makers were searched",
  members: "only the first 50 Beacon members were searched",
};
/** Plain words for the backend's truncation reasons (`member_edges:<id>`, `target_edges:<id>`). */
export function truncationText(reasons: string[]): string[] {
  const out = new Set<string>();
  for (const r of reasons) {
    if (r.startsWith("member_edges:"))
      out.add("some Beacon members have more recorded connections than are searched (500)");
    else if (r.startsWith("target_edges:"))
      out.add("some decision-makers have more recorded connections than are searched (200)");
    else out.add(REASON_TEXT[r] ?? "part of the network was not searched");
  }
  return [...out];
}

/** Plain words for `listConnections` partial-result reasons. */
export function connectionTruncationText(reasons: string[]): string[] {
  return reasons.map((r) =>
    r === "connection_scan"
      ? "only the first 400 recorded connections were read, and ended connections count toward that"
      : "only the first 100 connections are shown",
  );
}

// ---------------------------------------------------------------- states

export type IntroState =
  | { kind: "empty_network" }
  | { kind: "no_targets" }
  | { kind: "no_paths" }
  | { kind: "paths" };

/** Which of the four mutually exclusive views applies. Truncation is separate: it can accompany any. */
export function introState(
  d: Pick<IntrosViewData, "memberCount" | "eligibleTargetCount" | "paths">,
): IntroState {
  if (d.memberCount === 0) return { kind: "empty_network" };
  if (d.eligibleTargetCount === 0) return { kind: "no_targets" };
  if (d.paths.length === 0) return { kind: "no_paths" };
  return { kind: "paths" };
}

/** Valley wording comes from the status the backend reports, never from a fixed assumption. */
export function valleyText(d: Pick<IntrosViewData, "valley" | "synthetic">): {
  badge: string;
  detail: string;
} {
  const nothing = "Nothing here means anyone has agreed to introduce.";
  return d.valley === "available"
    ? {
        badge: "Valley: connected",
        detail: `Valley connections are used together with connections entered by your team${d.synthetic ? " and the labelled synthetic scenario" : ""}. ${nothing}`,
      }
    : {
        badge: "Valley: not configured",
        detail: `Only connections entered by your team${d.synthetic ? " and the labelled synthetic scenario" : ""} are used. ${nothing}`,
      };
}

/** Counts from a partial search are lower bounds; the hint says so instead of implying a complete count. */
export const countHint = (full: string, truncated: boolean): string =>
  truncated ? "Partial search: there may be more" : full;

// ---------------------------------------------------------------- explanations

const lower = (s: string) => s.toLowerCase();

/**
 * Why a path is listed, in plain words from the path's own fields. It describes recorded ties and never
 * claims anyone is willing, available or has been asked to introduce.
 */
export function whyRecommended(p: PathView): string {
  const t = p.targetName;
  const rel = p.edges.filter((e) => e.kind === "relationship");
  const ties = (e: PathEdgeView) => (e.strength ? lower(STRENGTH_LABEL[e.strength]) : "recorded");
  if (p.class === "direct") {
    return `${p.memberName} has a ${ties(rel[0] as PathEdgeView)} recorded tie to ${t}. This is a recorded relationship, not a confirmed willingness to introduce.`;
  }
  if (p.class === "one_intermediary") {
    const [a, b] = rel as [PathEdgeView, PathEdgeView];
    return `${p.memberName} has a ${ties(a)} tie to ${p.intermediaryName}, who has a ${ties(b)} tie to ${t}. The path is only as strong as its weakest tie (${lower(STRENGTH_LABEL[p.weakest])}). Neither person has been asked to introduce.`;
  }
  const assoc = p.edges.find((e) => e.kind === "association");
  const kind = assoc?.associationType
    ? ASSOCIATION_LABEL[assoc.associationType]
    : "documented association";
  return `${p.memberName} has a ${ties(rel[0] as PathEdgeView)} tie to ${p.intermediaryName}. ${p.intermediaryName} and ${t} have a documented ${kind}. That is an association, not a relationship: it does not show they know each other.`;
}

export function freshnessText(p: PathView, now: number): string {
  const days = Math.floor((now - p.oldestConfirmedAt) / 86_400_000);
  return p.stale
    ? `Stale: the oldest tie was last confirmed ${new Date(p.oldestConfirmedAt).toISOString().slice(0, 10)}. Re-confirm before relying on it.`
    : `Oldest tie confirmed ${days <= 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`}.`;
}

export const isStaleAt = (lastConfirmedAt: number, now: number): boolean =>
  now - lastConfirmedAt > STALE_EDGE_MS;

// ---------------------------------------------------------------- permissions

/** What a signed-in role may do in the network controls. The backend enforces the same rules. */
export function networkPermissions(roles: readonly string[]) {
  const admin = roles.includes("admin");
  const reviewer = admin || roles.includes("reviewer");
  const editor = reviewer || roles.includes("analyst");
  return { canAddMember: admin, canEdit: editor, canRecordStrong: reviewer, canConfirm: reviewer };
}
export type NetworkPermissions = ReturnType<typeof networkPermissions>;
