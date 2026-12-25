import { describe, expect, it } from "vitest";
import { derivePaths } from "../domain/network/paths";
import { assoc, DAY, NOW, rel, target, workedExample } from "./networkTestKit";

const order = (over: Partial<ReturnType<typeof workedExample>>) =>
  derivePaths({ ...workedExample(), ...over }).map((p) => p.pathKey);

const shuffle = <T>(xs: T[], seed: number): T[] => {
  const a = [...xs];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
};

describe("introduction ranking (D35 to D37)", () => {
  it("orders the worked example P1, P2, P3, P4", () => {
    expect(order({})).toEqual([
      "BM-1||T-med",
      "BM-2|X-1|T-exec",
      "BM-1||T-exec",
      "BM-1|X-2|T-exec",
    ]);
  });

  it("supported relationship strength comes before intermediary count (D37)", () => {
    // A connected direct path ranks below a strong + strong one-intermediary path, and an established
    // direct path also ranks below it.
    for (const strength of ["connected", "established"] as const) {
      const edges = [
        rel("M", "T", { strength, confirmedBy: undefined }),
        rel("M", "X"),
        rel("X", "T"),
      ];
      expect(order({ members: ["M"], targets: [target("T")], edges })).toEqual(["M|X|T", "M||T"]);
    }
  });

  it("a one-intermediary path is limited by its weakest link", () => {
    const edges = [
      rel("M", "T", { strength: "established", confirmedBy: undefined }),
      rel("M", "X"),
      rel("X", "T", { strength: "connected", confirmedBy: undefined }),
    ];
    const paths = derivePaths({
      ...workedExample(),
      members: ["M"],
      targets: [target("T")],
      edges,
    });
    expect(paths.map((p) => [p.pathKey, p.weakest])).toEqual([
      ["M||T", "established"],
      ["M|X|T", "connected"],
    ]);
  });

  it("with equal strength, fewer intermediaries first", () => {
    const edges = [rel("M", "X"), rel("X", "T"), rel("M", "T")];
    expect(order({ members: ["M"], targets: [target("T")], edges })).toEqual(["M||T", "M|X|T"]);
  });

  it("potential introductions always rank after relationship paths, even when stronger and fresher", () => {
    const edges = [
      rel("M", "T", {
        strength: "connected",
        confirmedBy: undefined,
        lastConfirmedAt: NOW - 500 * DAY,
      }),
      rel("M", "X"),
      assoc("X", "T"),
    ];
    expect(order({ members: ["M"], targets: [target("T")], edges })).toEqual(["M||T", "M|X|T"]);
  });

  it("target relevance: verified before stakeholder, then executive, operational, clinical", () => {
    const targets = [
      target("T-clin", { roleCategory: "clinical" }),
      target("T-stake", { relevance: "relevant_stakeholder", roleCategory: "executive" }),
      target("T-op", { roleCategory: "operational" }),
      target("T-exec", { roleCategory: "executive" }),
    ];
    const edges = targets.map((t) => rel("M", t.id));
    expect(order({ members: ["M"], targets, edges })).toEqual([
      "M||T-exec",
      "M||T-op",
      "M||T-clin",
      "M||T-stake",
    ]);
  });

  it("fresh paths sort before stale ones at the same level, then newer first", () => {
    const targets = [target("T1"), target("T2"), target("T3")];
    const edges = [
      rel("M", "T1", { lastConfirmedAt: NOW - 600 * DAY }), // stale
      rel("M", "T2", { lastConfirmedAt: NOW - 100 * DAY }),
      rel("M", "T3", { lastConfirmedAt: NOW - 10 * DAY }),
    ];
    expect(order({ members: ["M"], targets, edges })).toEqual(["M||T3", "M||T2", "M||T1"]);
  });

  it("ties on every key are broken by the stable path key", () => {
    const targets = [target("T-b"), target("T-a")];
    const stamp = NOW - 20 * DAY;
    const edges = [
      rel("M", "T-b", { lastConfirmedAt: stamp }),
      rel("M", "T-a", { lastConfirmedAt: stamp }),
    ];
    expect(order({ members: ["M"], targets, edges })).toEqual(["M||T-a", "M||T-b"]);
  });

  it("is deterministic: 100 shuffles of members, targets and edges give one ordering", () => {
    const base = workedExample();
    const expected = derivePaths(base).map((p) => p.pathKey);
    for (let i = 1; i <= 100; i++) {
      const got = derivePaths({
        ...base,
        members: shuffle(base.members, i),
        targets: shuffle(base.targets, i * 7),
        edges: shuffle(base.edges, i * 13).map((e) =>
          i % 2 === 0 ? { ...e, aId: e.bId, bId: e.aId } : e,
        ),
      }).map((p) => p.pathKey);
      expect(got).toEqual(expected);
    }
  });
});
