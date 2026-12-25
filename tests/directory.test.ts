import { describe, expect, it } from "vitest";
import { facetsOf, filterAndSort } from "../domain/directory";

type Row = Parameters<typeof filterAndSort>[0][number];
const row = (externalId: string, name: string, states: string[], track: Row["track"]): Row => ({
  externalId,
  name,
  states,
  track,
});
const rows = [
  row("A0003", "beta Care", ["TX", "OK"], "enhanced"),
  row("A0001", "Alpha Health", ["TX"], "basic"),
  row("A0002", "Alpha Health", ["NY"], "basic"), // same name, different ID
  row("A0004", "Gamma", [], "unknown"),
];

describe("directory filter and ordering", () => {
  it("orders by case-insensitive name, then ACO ID (stable)", () => {
    expect(filterAndSort(rows, {}).map((r) => r.externalId)).toEqual([
      "A0001",
      "A0002",
      "A0003",
      "A0004",
    ]);
  });
  it("searches name or ACO ID, case-insensitively, ignoring surrounding space", () => {
    expect(filterAndSort(rows, { search: "  ALPHA " }).map((r) => r.externalId)).toEqual([
      "A0001",
      "A0002",
    ]);
    expect(filterAndSort(rows, { search: "a0003" }).map((r) => r.name)).toEqual(["beta Care"]);
  });
  it("filters by state (case-insensitive) and by track, combining with AND", () => {
    expect(filterAndSort(rows, { state: "tx" }).map((r) => r.externalId)).toEqual([
      "A0001",
      "A0003",
    ]);
    expect(filterAndSort(rows, { state: "TX", track: "basic" }).map((r) => r.externalId)).toEqual([
      "A0001",
    ]);
    expect(filterAndSort(rows, { state: "ZZ" })).toEqual([]);
  });
  it("does not mutate its input", () => {
    const copy = [...rows];
    filterAndSort(rows, { search: "a" });
    expect(rows).toEqual(copy);
  });
  it("facets list unique sorted states and track counts over the unfiltered set", () => {
    expect(facetsOf(rows)).toEqual({ states: ["NY", "OK", "TX"], basic: 2, enhanced: 1 });
  });
});
