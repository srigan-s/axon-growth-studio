import { describe, expect, it } from "vitest";
import { syntheticIntros } from "../app/_lib/introsPreview";
import { syntheticPeople } from "../app/_lib/peoplePreview";
import {
  SYNTHETIC_PEOPLE,
  SYNTHETIC_TARGETS,
  syntheticTargetEligibility,
} from "../domain/network/synthetic";
import { isCountable } from "../domain/people/eligibility";

const NOW = Date.parse("2026-12-18T00:00:00Z");
const SITE = "https://www.demo-aco.example/leadership";

describe("populated demo: displayed decision-maker status agrees with introduction targets", () => {
  const people = syntheticPeople("Demo ACO", SITE, "full", NOW).people;
  const intros = syntheticIntros("full", NOW);
  const displayed = new Map(people.map((p) => [p.displayName, p.eligibility]));
  const nameOf = new Map(SYNTHETIC_PEOPLE.map((p) => [p.id, p.name]));

  it("every introduction target is displayed as a countable decision-maker", () => {
    expect(intros.paths.length).toBeGreaterThan(0);
    for (const path of intros.paths) {
      const shown = displayed.get(path.targetName);
      expect(shown, `${path.targetName} must be listed`).toBeDefined();
      expect(isCountable(shown as never), `${path.targetName} is shown as ${shown}`).toBe(true);
    }
  });

  it("a person shown as a candidate or excluded is never an introduction target", () => {
    const targets = new Set(intros.paths.map((p) => p.targetName));
    for (const p of people)
      if (!isCountable(p.eligibility)) expect(targets.has(p.displayName)).toBe(false);
  });

  it("the displayed class equals the shared scenario's production classification for every target", () => {
    for (const t of SYNTHETIC_TARGETS) {
      const name = nameOf.get(t.personId) as string;
      expect(displayed.get(name), name).toBe(syntheticTargetEligibility(t, NOW).class);
    }
  });

  it("eligible scenario targets are exactly the people who have paths (when edges exist)", () => {
    const eligible = SYNTHETIC_TARGETS.filter((t) =>
      isCountable(syntheticTargetEligibility(t, NOW).class),
    )
      .map((t) => nameOf.get(t.personId))
      .sort();
    expect([...new Set(intros.paths.map((p) => p.targetName))].sort()).toEqual(eligible);
    expect(intros.eligibleTargetCount).toBe(eligible.length);
  });

  it("both views use the same evaluation date, so they agree at any date", () => {
    // Scenario evidence ages are relative to the evaluation date, so the answer is stable; what matters is
    // that the list and the paths cannot disagree for any date the demo is rendered at.
    for (const at of [NOW, NOW + 400 * 86_400_000, NOW - 30 * 86_400_000]) {
      const list = new Map(
        syntheticPeople("Demo ACO", SITE, "full", at).people.map((p) => [
          p.displayName,
          p.eligibility,
        ]),
      );
      for (const path of syntheticIntros("full", at).paths)
        expect(isCountable(list.get(path.targetName) as never), path.targetName).toBe(true);
    }
  });
});
