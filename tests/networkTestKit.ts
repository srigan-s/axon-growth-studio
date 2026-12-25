import type { PathEdge, PathTarget } from "../domain/network/paths";

export const NOW = Date.parse("2026-12-18T00:00:00Z");
export const DAY = 24 * 3600 * 1000;

let n = 0;
/** A supported, fresh, active relationship unless overridden. */
export function rel(a: string, b: string, over: Partial<PathEdge> = {}): PathEdge {
  const strength = over.strength ?? "strong";
  return {
    id: `e${++n}`,
    aId: a,
    bId: b,
    kind: "relationship",
    strength,
    basis: "manual_assertion",
    provider: "manual",
    note: "Worked together on a documented project.",
    ...(strength === "strong" ? { confirmedBy: "reviewer" } : {}),
    lastConfirmedAt: NOW - 30 * DAY,
    ...over,
  };
}

export function assoc(a: string, b: string, over: Partial<PathEdge> = {}): PathEdge {
  return {
    id: `e${++n}`,
    aId: a,
    bId: b,
    kind: "association",
    associationType: "board_service",
    basis: "documented_public_source",
    provider: "manual",
    evidenceUrl: "https://news.demo-press.example/board",
    lastConfirmedAt: NOW - 30 * DAY,
    ...over,
  };
}

export const target = (id: string, over: Partial<PathTarget> = {}): PathTarget => ({
  id,
  relevance: "verified_leadership",
  roleCategory: "executive",
  ...over,
});

/** The worked example of plan 2.8. */
export function workedExample() {
  return {
    members: ["BM-1", "BM-2"],
    targets: [
      target("T-exec", { roleCategory: "executive" }),
      target("T-med", { roleCategory: "clinical" }),
    ],
    edges: [
      rel("BM-1", "T-med"), // P1
      rel("BM-2", "X-1"), // P2
      rel("X-1", "T-exec"),
      rel("BM-1", "T-exec", { strength: "connected", confirmedBy: undefined, note: undefined }), // P3
      rel("BM-1", "X-2"), // P4
      assoc("X-2", "T-exec"),
    ],
    excluded: new Set<string>(),
    now: NOW,
  };
}
