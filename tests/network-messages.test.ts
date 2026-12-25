import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EDGE_ERROR_TEXT, friendlyNetworkError } from "../domain/network/messages";
import { labelPeople } from "../domain/network/present";

describe("friendlyNetworkError", () => {
  it("has plain wording for every code validateEdge can emit", () => {
    const source = readFileSync("domain/network/validate.ts", "utf8");
    const codes = [...source.matchAll(/errors\.push\("([a-z_]+)"\)/g)].map((m) => m[1] as string);
    expect(codes.length).toBeGreaterThan(10);
    for (const code of codes) {
      expect(EDGE_ERROR_TEXT[code], code).toBeTruthy();
      expect(EDGE_ERROR_TEXT[code]).not.toMatch(/_/);
    }
  });

  it("turns joined codes into sentences and strips a leading reason code", () => {
    expect(friendlyNetworkError("self_edge, endpoint_suppressed")).toMatch(/^Choose two different/);
    expect(
      friendlyNetworkError("edge_exists: an active edge of this kind already joins them."),
    ).toBe("An active edge of this kind already joins them.");
    expect(friendlyNetworkError("ambiguous_suppressed: a person was removed.")).not.toMatch(
      /ambiguous_suppressed/,
    );
  });

  it("passes unknown messages through unchanged, so nothing is hidden", () => {
    expect(friendlyNetworkError("Insufficient role.")).toBe("Insufficient role.");
    expect(friendlyNetworkError("Something went wrong. Try again.")).toBe(
      "Something went wrong. Try again.",
    );
  });
});

describe("labelPeople", () => {
  const p = (id: string, name: string, addedAt: number, descriptor?: string) => ({
    id,
    name,
    addedAt,
    descriptor: descriptor ?? null,
  });
  const D = 86_400_000;
  it("leaves unique names plain and uses the descriptor for same-name people", () => {
    const l = labelPeople([
      p("a", "Pat Between", 0, "Acme"),
      p("b", "Quinn Other", 0),
      p("c", "Pat Between", 0),
    ]);
    expect(l.get("a")).toBe("Pat Between (Acme)");
    expect(l.get("b")).toBe("Quinn Other");
    expect(l.get("c")).toBe("Pat Between");
  });
  it("falls back to the added date, then an id suffix, and is order independent", () => {
    const ppl = [
      p("id-0001", "Pat Between", 0),
      p("id-0002", "Pat Between", D),
      p("id-0003", "Pat Between", D),
    ];
    const a = labelPeople(ppl);
    const b = labelPeople([...ppl].reverse());
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
    expect(new Set(a.values()).size).toBe(3);
    expect(a.get("id-0001")).toBe("Pat Between · added 1970-01-01");
    expect(a.get("id-0002")).toMatch(/#0002$/);
  });
});
