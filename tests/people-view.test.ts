import { describe, expect, it } from "vitest";
import { syntheticPeople } from "../app/_lib/peoplePreview";
import {
  creditsLeft,
  discoveryState,
  estimateTenths,
  type RunView,
  sortPeople,
  summarizePeople,
} from "../app/_lib/peopleView";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const run = (status: RunView["status"], ageDays: number, over: Partial<RunView> = {}): RunView => ({
  runId: `${status}-${ageDays}`,
  status,
  provider: "sixtyfour_company_intelligence",
  creditTenths: 0,
  reservedTenths: 0,
  errorCode: null,
  counts: null,
  startedAt: NOW - ageDays * DAY,
  completedAt: NOW - ageDays * DAY,
  ...over,
});

describe("people view model", () => {
  it("credits left is unknown (not zero) when live discovery is off, and never negative", () => {
    expect(
      creditsLeft({ liveEnabled: false, limitTenths: 0, spentTenths: 0, reservedTenths: 0 }),
    ).toBeNull();
    expect(
      creditsLeft({ liveEnabled: true, limitTenths: 100, spentTenths: 90, reservedTenths: 5 }),
    ).toBe(5);
    expect(
      creditsLeft({ liveEnabled: true, limitTenths: 30, spentTenths: 24, reservedTenths: 10 }),
    ).toBe(0);
  });

  it("a synthetic account costs nothing; a real one reserves 0.5 credits per account", () => {
    expect(estimateTenths(3, true)).toBe(0);
    expect(estimateTenths(3, false)).toBe(15);
  });

  it("reuses a completed result under 30 days and marks an older one stale", () => {
    expect(discoveryState([run("completed", 3)], NOW).kind).toBe("fresh");
    expect(discoveryState([run("completed", 45)], NOW).kind).toBe("stale");
    expect(discoveryState([run("skipped_fresh", 1), run("completed", 3)], NOW).kind).toBe("fresh");
  });

  it("an active run wins; failures and partial results are reported as such", () => {
    expect(discoveryState([run("running", 0), run("completed", 40)], NOW).kind).toBe("active");
    expect(discoveryState([run("partial", 0)], NOW).kind).toBe("partial");
    expect(discoveryState([run("failed", 0, { errorCode: "unavailable" })], NOW).kind).toBe(
      "failed",
    );
    expect(
      discoveryState([run("skipped_budget", 0, { errorCode: "budget_exhausted" })], NOW).kind,
    ).toBe("skipped");
    expect(discoveryState([], NOW).kind).toBe("none");
  });

  it("a failed search after an older good result still shows the failure", () => {
    expect(discoveryState([run("failed", 0), run("completed", 5)], NOW).kind).toBe("failed");
  });

  it("the synthetic preview is labelled, derives eligibility from the domain, and never counts candidates", () => {
    const d = syntheticPeople("Demo ACO", "https://www.demo-aco.example/leadership", "full", NOW);
    expect(d.people.every((p) => p.origin === "synthetic")).toBe(true);
    const by = Object.fromEntries(d.people.map((p) => [p.displayName, p.eligibility]));
    expect(by["Avery Testwell"]).toBe("verified_leadership");
    expect(by["Morgan Placeholder"]).toBe("verified_leadership"); // same claims as the network scenario
    expect(by["Devon Samplerton"]).toBe("candidate"); // provider-only, even with a reviewer's confirmation of the profile
    expect(by["Riley Fixture"]).toBe("candidate"); // stale evidence
    expect(summarizePeople(d.people)).toEqual({ verified: 2, stakeholders: 0, candidates: 2 });
    expect(sortPeople(d.people)[0]?.displayName).toBe("Avery Testwell");
  });

  it("the unavailable-provider preview has no people and no invented runs", () => {
    const d = syntheticPeople("Demo ACO", "https://www.demo-aco.example/leadership", "off", NOW);
    expect(d.people).toHaveLength(0);
    expect(d.runs).toHaveLength(0);
    expect(d.budget.liveEnabled).toBe(false);
  });
});
