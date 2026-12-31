import { describe, expect, it } from "vitest";
import { theirAnswer } from "../domain/customerPage";
import { DAY_MS, isReady, needsFor, nextStep, type PlanDates, progress } from "../domain/plans";

const BEGAN = 1_800_000_000_000;
const on = (d: Partial<PlanDates>): PlanDates => ({
  explore: null,
  evaluate: null,
  enterprise: null,
  ...d,
});

describe("where a customer is", () => {
  it.each([
    ["the first hour", 0.04, 1, 14],
    ["the last free day", 13.9, 14, 1],
    ["the day after", 14, 15, 0],
    ["a clock that runs behind", -0.5, 1, 14],
  ])("counts %s", (_, after, day, daysLeft) => {
    expect(progress(on({ explore: BEGAN }), BEGAN + after * DAY_MS)).toEqual({
      step: "explore",
      day,
      of: 14,
      daysLeft,
    });
  });

  it("goes by the last step that began, and Enterprise has no end", () => {
    const dates = on({ explore: BEGAN, evaluate: BEGAN + DAY_MS });
    expect(progress(dates, BEGAN + DAY_MS)).toMatchObject({ step: "evaluate", day: 1, of: 90 });
    expect(progress({ ...dates, enterprise: BEGAN + 2 * DAY_MS }, BEGAN + 400 * DAY_MS)).toEqual({
      step: "enterprise",
      day: 399,
      of: null,
      daysLeft: null,
    });
    expect(progress(on({}), BEGAN)).toBeNull();
    expect(nextStep("enterprise")).toBeUndefined();
  });

  it("is ready only when everything is known and good", () => {
    const facts = { passed: true, keep: true, security: true };
    expect(isReady(needsFor("explore", facts, "Invented"))).toBe(true);
    expect(isReady(needsFor("explore", facts, null))).toBe(false);
    expect(isReady(needsFor("explore", { ...facts, keep: false }, "Invented"))).toBe(false);
    // Security signs off once, before their data goes in.
    expect(isReady(needsFor("evaluate", { ...facts, security: false }, "Invented"))).toBe(true);
    expect(isReady(needsFor("enterprise", facts, "Invented"))).toBe(false);
  });
});

it("lets one yes speak for a company, and one no for nobody else", () => {
  expect(theirAnswer([null, "no", "yes"])).toBe("yes");
  expect(theirAnswer(["no", "later"])).toBe("later");
  expect(theirAnswer(["no", null])).toBe("no");
  expect(theirAnswer([null])).toBeNull();
});
