import { describe, expect, it } from "vitest";
import { groupAsks, suggestAsks } from "../domain/asks";

// Every company and request below is invented.
const ask = (organizationId: string, text: string, at: number) => ({
  organizationId,
  company: `Fixture ${organizationId}`,
  ask: text,
  at,
});
const ASKS = [
  ask("one", "Export results to a spreadsheet", 1),
  ask("one", "Single sign-on", 2),
  ask("two", "export results to a spreadsheet.", 3),
  ask("two", "Export results to a spreadsheet!", 4),
  ask("three", "Run it on our own servers", 5),
];

describe("grouping what customers asked for", () => {
  it("puts the most asked first and counts each company once", () => {
    const [first, ...rest] = groupAsks(ASKS);
    expect(first).toMatchObject({ ask: "Export results to a spreadsheet", latest: 4 });
    expect(first?.companies.map((c) => c.id)).toEqual(["one", "two"]);
    expect(rest.map((g) => g.ask)).toEqual(["Run it on our own servers", "Single sign-on"]);
  });

  it("never merges different words by guessing", () => {
    expect(groupAsks([ask("one", "Single sign-on", 1), ask("two", "SSO login", 2)])).toHaveLength(
      2,
    );
  });

  it("suggests only what others asked for, closest to the typed words first", () => {
    const groups = groupAsks(ASKS);
    const names = (id: string, typed: string) => suggestAsks(groups, id, typed).map((g) => g.ask);
    expect(names("two", "")).toEqual(["Run it on our own servers", "Single sign-on"]);
    expect(names("two", "can people sign on")).toEqual([
      "Single sign-on",
      "Run it on our own servers",
    ]);
    expect(names("three", "")[0]).toBe("Export results to a spreadsheet");
  });
});
