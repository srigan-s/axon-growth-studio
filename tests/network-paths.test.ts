import { describe, expect, it } from "vitest";
import { derivePaths, supportedAssociation, supportedRelationship } from "../domain/network/paths";
import { valleyProvider } from "../domain/network/provider";
import { assoc, DAY, NOW, rel, target, workedExample } from "./networkTestKit";

const derive = (over: Partial<ReturnType<typeof workedExample>>) =>
  derivePaths({ ...workedExample(), ...over });
const keys = (paths: { pathKey: string }[]) => paths.map((p) => p.pathKey);

describe("introduction paths", () => {
  it("derives direct, one-intermediary and potential paths for the worked example", () => {
    const paths = derive({});
    expect(paths.map((p) => [p.pathKey, p.class])).toEqual([
      ["BM-1||T-med", "direct"],
      ["BM-2|X-1|T-exec", "one_intermediary"],
      ["BM-1||T-exec", "direct"],
      ["BM-1|X-2|T-exec", "potential"],
    ]);
  });

  it("a reversed pair is the same edge: direction of storage does not matter", () => {
    const a = derive({ members: ["M"], targets: [target("T")], edges: [rel("M", "T")] });
    const b = derive({ members: ["M"], targets: [target("T")], edges: [rel("T", "M")] });
    expect(keys(a)).toEqual(["M||T"]);
    expect(keys(b)).toEqual(["M||T"]);
  });

  it("duplicate active edges for one pair are counted once, keeping the newest confirmation", () => {
    const older = rel("M", "T", { id: "old", lastConfirmedAt: NOW - 400 * DAY });
    const newer = rel("T", "M", { id: "new", lastConfirmedAt: NOW - 5 * DAY });
    const paths = derive({ members: ["M"], targets: [target("T")], edges: [older, newer] });
    expect(paths).toHaveLength(1);
    expect(paths[0]?.edges[0]?.id).toBe("new");
  });

  it("a supported relationship wins over an association for the same pair (never counted twice)", () => {
    const paths = derive({
      members: ["M"],
      targets: [target("T")],
      edges: [rel("M", "X"), rel("X", "T"), assoc("X", "T")],
    });
    expect(paths.map((p) => p.class)).toEqual(["one_intermediary"]);
  });

  it("an association is used when the relationship for that pair is unsupported", () => {
    const unsupported = rel("X", "T", { confirmedBy: undefined }); // strong without a reviewer
    expect(supportedRelationship(unsupported)).toBe(false);
    const paths = derive({
      members: ["M"],
      targets: [target("T")],
      edges: [rel("M", "X"), unsupported, assoc("X", "T")],
    });
    expect(paths.map((p) => p.class)).toEqual(["potential"]);
  });

  it("ignores unsupported relationships and unrepresentable or unevidenced associations", () => {
    const strongNoEvidence = rel("M", "T", { note: "short", evidenceUrl: undefined });
    const noStrength = rel("M", "T", { strength: undefined });
    const weakAssoc = assoc("X", "T", { associationType: "shared_university" as never });
    const noUrl = assoc("X", "T", { evidenceUrl: undefined });
    expect(supportedRelationship(strongNoEvidence)).toBe(false);
    expect(supportedRelationship(noStrength)).toBe(false);
    expect(supportedAssociation(weakAssoc)).toBe(false);
    expect(supportedAssociation(noUrl)).toBe(false);
    expect(
      derive({ members: ["M"], targets: [target("T")], edges: [strongNoEvidence, noStrength] }),
    ).toEqual([]);
    expect(
      derive({
        members: ["M"],
        targets: [target("T")],
        edges: [rel("M", "X"), weakAssoc],
      }),
    ).toEqual([]);
    expect(
      derive({ members: ["M"], targets: [target("T")], edges: [rel("M", "X"), noUrl] }),
    ).toEqual([]);
  });

  it("an association never makes a path on its own: it needs a member relationship to the intermediary", () => {
    expect(
      derive({ members: ["M"], targets: [target("T")], edges: [assoc("M", "T"), assoc("X", "T")] }),
    ).toEqual([]);
  });

  it("ended edges are ignored", () => {
    const ended = rel("M", "T", { endedAt: NOW - DAY });
    expect(derive({ members: ["M"], targets: [target("T")], edges: [ended] })).toEqual([]);
  });

  it("suppressed or excluded people remove every path through or to them", () => {
    const edges = [rel("M", "X"), rel("X", "T"), rel("M", "T", { strength: "connected" })];
    expect(keys(derive({ members: ["M"], targets: [target("T")], edges }))).toEqual([
      "M|X|T",
      "M||T",
    ]);
    expect(
      keys(derive({ members: ["M"], targets: [target("T")], edges, excluded: new Set(["X"]) })),
    ).toEqual(["M||T"]);
    expect(
      derive({ members: ["M"], targets: [target("T")], edges, excluded: new Set(["T"]) }),
    ).toEqual([]);
    expect(
      derive({ members: ["M"], targets: [target("T")], edges, excluded: new Set(["M"]) }),
    ).toEqual([]);
  });

  it("cycles cannot loop or repeat a path: traversal is one bounded step", () => {
    // M-X, X-T, T-M (triangle) and X-Y, Y-M (a second cycle through another external).
    const edges = [
      rel("M", "X"),
      rel("X", "T"),
      rel("T", "M", { strength: "established", confirmedBy: undefined }),
      rel("X", "Y"),
      rel("Y", "M"),
    ];
    const paths = derive({ members: ["M"], targets: [target("T")], edges });
    expect(new Set(keys(paths)).size).toBe(paths.length);
    expect(keys(paths).sort()).toEqual(["M|X|T", "M||T"].sort());
    expect(paths.every((p) => p.hops <= 1)).toBe(true);
  });

  it("an intermediary is external: never the member, the target or another Beacon member", () => {
    const paths = derive({
      members: ["M", "M2"],
      targets: [target("T")],
      edges: [rel("M", "M2"), rel("M2", "T")],
    });
    // M2 reaches T directly; M cannot use M2 as an intermediary.
    expect(keys(paths)).toEqual(["M2||T"]);
  });

  it("a Beacon member is never a target", () => {
    expect(derive({ members: ["M"], targets: [target("M")], edges: [rel("M", "M")] })).toEqual([]);
  });

  it("carries provenance and freshness on every path edge", () => {
    const [p] = derive({ members: ["M"], targets: [target("T")], edges: [rel("M", "T")] });
    expect(p?.edges[0]).toMatchObject({ provider: "manual", basis: "manual_assertion" });
    expect(p?.oldestConfirmedAt).toBe(NOW - 30 * DAY);
    expect(p?.stale).toBe(false);
  });

  it("flags a path stale after 18 months, judged by its oldest edge", () => {
    const [fresh] = derive({
      members: ["M"],
      targets: [target("T")],
      edges: [rel("M", "T", { lastConfirmedAt: NOW - 540 * DAY })],
    });
    const [stale] = derive({
      members: ["M"],
      targets: [target("T")],
      edges: [rel("M", "T", { lastConfirmedAt: NOW - 560 * DAY })],
    });
    expect(fresh?.stale).toBe(false);
    expect(stale?.stale).toBe(true);
    const [mixed] = derive({
      members: ["M"],
      targets: [target("T")],
      edges: [rel("M", "X"), rel("X", "T", { lastConfirmedAt: NOW - 700 * DAY })],
    });
    expect(mixed?.stale).toBe(true);
  });

  it("does the same work for production and synthetic data: provider is provenance, not logic", () => {
    const real = derive({ members: ["M"], targets: [target("T")], edges: [rel("M", "T")] });
    const synth = derive({
      members: ["M"],
      targets: [target("T")],
      edges: [rel("M", "T", { provider: "synthetic", basis: "synthetic_fixture" })],
    });
    expect(keys(real)).toEqual(keys(synth));
  });
});

describe("Valley", () => {
  it("is not configured and returns no edges", async () => {
    expect(valleyProvider.status()).toBe("not_configured");
    expect(await valleyProvider.listEdges({ professionalIds: ["a"] })).toEqual([]);
  });
});
