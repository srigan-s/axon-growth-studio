import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evaluate } from "../domain/evaluation";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));

describe("evaluation", () => {
  it("matches the stored results and stays above the accepted floor", async () => {
    const snapshot = read("data/snapshot.json");
    const r = await evaluate(
      snapshot.organizations,
      read("data/evaluation/labels.json"),
      snapshot.builtOn,
    );
    // If this fails after a deliberate rule change, review the difference and run `npm run evaluate`.
    expect(JSON.parse(JSON.stringify(r))).toEqual(read("data/evaluation/results.json"));
    expect(r.citations.traced).toBe(r.citations.claims);
    expect(r.entities.wrongMerges).toBe(0);
    expect(r.consistency.identical).toBe(r.organizations);
    expect(r.workflows.precision).toBeGreaterThanOrEqual(70);
    expect(r.workflows.recall).toBeGreaterThanOrEqual(90);
  });
});
