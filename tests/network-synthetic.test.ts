import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { derivePaths } from "../domain/network/paths";
import {
  SYNTHETIC_EDGES,
  SYNTHETIC_LABEL,
  SYNTHETIC_PEOPLE,
  SYNTHETIC_TARGETS,
} from "../domain/network/synthetic";
import { validateEdge } from "../domain/network/validate";
import { classifyEligibility } from "../domain/people/eligibility";
import { hasContactPattern } from "../domain/people/sanitize";
import { classifySource } from "../domain/people/sources";
import { NOW, rel } from "./networkTestKit";

const fx = JSON.parse(readFileSync("fixtures/people/synthetic-v2.json", "utf8"));

describe("synthetic network scenario (shared by tests, the loader and the preview)", () => {
  it("agrees with the reviewed JSON fixture", () => {
    const byId = new Map<string, { displayName: string }>(
      fx.professionals.map((p: { id: string; displayName: string }) => [p.id, p]),
    );
    for (const p of SYNTHETIC_PEOPLE) expect(byId.get(p.id)?.displayName).toBe(p.name);
    expect(SYNTHETIC_EDGES).toHaveLength(fx.edges.length);
    for (const [i, e] of SYNTHETIC_EDGES.entries()) {
      const j = fx.edges[i];
      expect([e.a, e.b, e.kind, e.strength, e.associationType]).toEqual([
        j.aId,
        j.bId,
        j.kind,
        j.strength,
        j.associationType,
      ]);
    }
    for (const t of SYNTHETIC_TARGETS) {
      const a = fx.affiliations.find(
        (x: { professionalId: string }) => x.professionalId === t.personId,
      );
      expect([t.title, t.employer]).toEqual([a.title, a.employerName]);
    }
  });

  it("is labelled, fictional and free of contact data", () => {
    expect(SYNTHETIC_LABEL).toMatch(/SYNTHETIC/);
    expect(
      hasContactPattern(JSON.stringify([SYNTHETIC_PEOPLE, SYNTHETIC_TARGETS, SYNTHETIC_EDGES])),
    ).toBe(false);
  });

  it("every edge passes production edge validation as synthetic data", () => {
    const facts = new Map(
      SYNTHETIC_PEOPLE.map((p) => [
        p.id,
        { workspaceId: "w", origin: "synthetic" as const, suppressed: false },
      ]),
    );
    for (const e of SYNTHETIC_EDGES) {
      const input = {
        aId: e.a,
        bId: e.b,
        kind: e.kind,
        strength: e.strength,
        associationType: e.associationType,
        basis: "synthetic_fixture" as const,
        provider: "synthetic" as const,
        evidenceUrl: e.evidenceUrl,
        note: e.note,
        ...(e.confirmed ? { confirmedBy: "synthetic-fixture", confirmedAt: NOW } : {}),
      };
      expect(validateEdge(input, facts.get(e.a), facts.get(e.b), "w"), JSON.stringify(e)).toEqual(
        [],
      );
    }
  });

  it("targets classify as intended through production eligibility, and only eligible ones get paths", () => {
    const klass = new Map<string, string>();
    for (const t of SYNTHETIC_TARGETS) {
      const p = SYNTHETIC_PEOPLE.find((x) => x.id === t.personId);
      klass.set(
        t.personId,
        classifyEligibility(
          {
            title: t.title,
            reviewState: "unreviewed",
            hasProfileKey: !!p?.profileUrl,
            suppressed: false,
            identityConflictUnresolved: false,
            claims: t.claims.map((c) => ({
              claimType: c.claimType,
              sourceKind:
                classifySource(c.url, ["https://www.demo-aco.example/"])?.kind ?? c.sourceKind,
              verification: c.verification,
              url: c.url,
              checkedAt: NOW - c.ageDays * 86_400_000,
            })),
          },
          NOW,
        ).class,
      );
    }
    expect(Object.fromEntries(klass)).toEqual({
      "T-exec": "verified_leadership",
      "T-med": "verified_leadership",
      "T-cand": "candidate",
    });
    // The pure derivation ignores a person who is not passed as a target.
    expect(
      derivePaths({
        members: ["M"],
        targets: [],
        edges: [rel("M", "T-cand")],
        excluded: new Set(),
        now: NOW,
      }),
    ).toEqual([]);
  });
});
