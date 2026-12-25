import { describe, expect, it } from "vitest";
import { syntheticIntros } from "../app/_lib/introsPreview";
import {
  countHint,
  freshnessText,
  introState,
  networkPermissions,
  truncationText,
  valleyText,
  whyRecommended,
} from "../app/_lib/introsView";
import { hasContactPattern } from "../domain/people/sanitize";

const NOW = Date.parse("2026-12-18T00:00:00Z");

describe("introductions view model", () => {
  it("Valley wording follows the reported status, and partial counts say they are partial", () => {
    expect(valleyText({ valley: "not_configured", synthetic: false })).toMatchObject({
      badge: "Valley: not configured",
    });
    expect(valleyText({ valley: "not_configured", synthetic: false }).detail).toMatch(
      /^Only connections entered by your team are used/,
    );
    const on = valleyText({ valley: "available", synthetic: false });
    expect(on.badge).toBe("Valley: connected");
    expect(on.detail).not.toMatch(/^Only/);
    expect(countHint("x", true)).toMatch(/Partial search/);
    expect(countHint("x", false)).toBe("x");
  });

  it("the preview runs the shared derivation and ranking: the worked-example order and backend-style counts", () => {
    const d = syntheticIntros("full", NOW);
    expect(d.paths.map((p) => [p.memberName, p.intermediaryName, p.targetName, p.class])).toEqual([
      ["Riley Sampleton", null, "Morgan Placeholder", "direct"],
      ["Jordan Fixturewell", "Pat Intermediate", "Avery Testwell", "one_intermediary"],
      ["Riley Sampleton", null, "Avery Testwell", "direct"],
      ["Riley Sampleton", "Lee Associate", "Avery Testwell", "potential"],
    ]);
    expect(d.counts).toEqual({ direct: 2, oneIntermediary: 1, potential: 1 });
    expect(d).toMatchObject({ synthetic: true, valley: "not_configured", truncated: false });
    expect(introState(d).kind).toBe("paths");
  });

  it("selects exactly one state: empty network, no targets, no path, paths", () => {
    expect(introState(syntheticIntros("empty", NOW)).kind).toBe("empty_network");
    expect(introState(syntheticIntros("nopaths", NOW)).kind).toBe("no_paths");
    expect(introState({ memberCount: 2, eligibleTargetCount: 0, paths: [] }).kind).toBe(
      "no_targets",
    );
    expect(syntheticIntros("empty", NOW).counts).toEqual({
      direct: 0,
      oneIntermediary: 0,
      potential: 0,
    });
  });

  it("truncation and staleness are carried, never hidden", () => {
    const t = syntheticIntros("truncated", NOW);
    expect(t.truncated).toBe(true);
    expect(truncationText(t.truncatedReasons).join(" ")).toMatch(/200/);
    expect(truncationText(["whatever"])).toEqual(["part of the network was not searched"]);
    const s = syntheticIntros("stale", NOW);
    const stale = s.paths.find((p) => p.stale);
    expect(stale?.targetName).toBe("Avery Testwell");
    expect(freshnessText(stale as never, NOW)).toMatch(/^Stale/);
    // A stale path sorts after fresh paths of the same class and strength.
    expect(s.paths.findIndex((p) => p.stale)).toBeGreaterThan(0);
  });

  it("explanations describe recorded ties and never imply willingness or a request", () => {
    for (const p of syntheticIntros("full", NOW).paths) {
      const why = whyRecommended(p);
      expect(why).toMatch(/recorded|tie|association/);
      expect(why).not.toMatch(/willing to|agreed to|will introduce|can introduce|warm/i);
    }
    const pot = syntheticIntros("full", NOW).paths.find((p) => p.class === "potential");
    expect(whyRecommended(pot as never)).toMatch(/association, not a relationship/);
  });

  it("role gates mirror the backend: only admins add members; strong ties and confirmation need a reviewer", () => {
    expect(networkPermissions(["analyst"])).toEqual({
      canAddMember: false,
      canEdit: true,
      canRecordStrong: false,
      canConfirm: false,
    });
    expect(networkPermissions(["reviewer"])).toMatchObject({
      canAddMember: false,
      canRecordStrong: true,
      canConfirm: true,
    });
    expect(networkPermissions(["admin"])).toMatchObject({
      canAddMember: true,
      canEdit: true,
      canConfirm: true,
    });
    expect(networkPermissions([])).toMatchObject({ canEdit: false });
  });

  it("every preview variant is labelled synthetic and free of contact data", () => {
    for (const v of ["full", "empty", "nopaths", "truncated", "stale"] as const) {
      const d = syntheticIntros(v, NOW);
      expect(d.synthetic).toBe(true);
      expect(hasContactPattern(JSON.stringify(d, (_k, v) => (typeof v === "number" ? 0 : v)))).toBe(
        false,
      );
      expect(d.network?.members.length ?? 0).toBe(d.memberCount);
    }
  });
});
