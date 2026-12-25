import { describe, expect, it } from "vitest";
import { creditSummary, nextSteps, type PeopleOverview } from "../app/_lib/dashboardView";

const item = (n: string) => ({ organizationId: `id-${n}`, externalId: n, name: `ACO ${n}` });
const base = (next: Partial<PeopleOverview["next"]> = {}): PeopleOverview => ({
  truncated: false,
  accountsWithDecisionMakers: 0,
  accountsWithSupportedPaths: 0,
  verifiedLeaders: 0,
  relevantStakeholders: 0,
  paths: { direct: 0, oneIntermediary: 0, potential: 0 },
  memberCount: 0,
  next: {
    research: { count: 0, items: [] },
    leadership: { count: 0, items: [] },
    network: { count: 0, items: [] },
    review: { count: 0, items: [] },
    ...next,
  },
});

describe("dashboard next steps", () => {
  it("lists only non-empty steps, in workflow order, naming the accounts", () => {
    const steps = nextSteps(
      base({
        review: { count: 1, items: [item("A2")] },
        research: { count: 5, items: [item("A1"), item("A3"), item("A4")] },
      }),
    );
    expect(steps.map((s) => s.key)).toEqual(["research", "review"]);
    expect(steps[0]?.title).toBe("Research 5 shortlisted accounts");
    expect(steps[0]?.accounts).toBe("ACO A1, ACO A3, ACO A4, …");
    expect(steps[1]?.title).toBe("Review candidates at 1 account");
    expect(steps[1]?.first.externalId).toBe("A2");
  });

  it("has no steps when nothing is waiting", () => {
    expect(nextSteps(base())).toEqual([]);
  });
});

describe("Sixtyfour credit summary", () => {
  it("is null (not zero) when no credit budget is configured", () => {
    expect(
      creditSummary({ liveEnabled: false, limitTenths: 0, spentTenths: 0, reservedTenths: 0 }),
    ).toBeNull();
    expect(creditSummary(null)).toBeNull();
  });

  it("reports credits in whole-and-tenths, separate from dollars", () => {
    expect(
      creditSummary({ liveEnabled: true, limitTenths: 100, spentTenths: 15, reservedTenths: 5 }),
    ).toEqual({ limit: "10.0", spent: "1.5", reserved: "0.5", left: "8.0" });
  });
});
