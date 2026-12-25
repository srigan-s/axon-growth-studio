import { describe, expect, it } from "vitest";
import { restrictionsOf } from "../domain/research/availability";
import { type BudgetState, RESEARCH_RESERVE_MICROS } from "../domain/research/budget";

const base: BudgetState = {
  limitMicros: 5_000_000,
  spentMicros: 749_776,
  reservedMicros: 0,
  realRunsStarted: 5,
  realRunsLimit: 10,
};
const codes = (s: BudgetState, running = false) =>
  restrictionsOf(s, RESEARCH_RESERVE_MICROS, running).map((r) => r.code);

describe("restrictionsOf", () => {
  it("is empty when dollars and runs remain", () => {
    expect(codes(base)).toEqual([]);
  });
  it("names the run allowance without blaming dollars", () => {
    expect(codes({ ...base, realRunsStarted: 10 })).toEqual(["run_allowance_exhausted"]);
  });
  it("names the monetary budget without blaming the allowance", () => {
    expect(codes({ ...base, spentMicros: 4_500_000 })).toEqual(["budget_exhausted"]);
  });
  it("separates money held by a running run from money spent", () => {
    expect(codes({ ...base, reservedMicros: RESEARCH_RESERVE_MICROS * 4 })).toEqual([
      "funds_reserved",
    ]);
  });
  it("lists every active cause and never hides one behind another", () => {
    expect(codes({ ...base, spentMicros: 4_500_000, realRunsStarted: 10 }, true)).toEqual([
      "budget_exhausted",
      "run_allowance_exhausted",
      "run_in_progress",
    ]);
  });
  it("uses the stored allowance, not a hard-coded number", () => {
    const text = restrictionsOf({ ...base, realRunsStarted: 7, realRunsLimit: 7 }, 1).at(0)?.detail;
    expect(text).toContain("7 of 7");
  });
});
