import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ROSTER_EXCLUDED_COLUMNS, ROSTER_RETAINED_COLUMNS } from "../domain/roster/columns";
import { countsOf, isReconciled, parseRosterCsv } from "../domain/roster/parse";
import { fixtureBytes, manifest } from "./helpers";

// Hash of the ORIGINAL CMS bytes, recorded in DATA_SOURCES.md and verified on download (2026-12-09).
const ORIGINAL_SOURCE_SHA256 = "e8639a0f4f4bcfa5ea2744b04b9336efe806229ba0c0c7cd2fcc121fdff9b7c4";

describe("pinned roster fixture", () => {
  it("source and fixture hashes are both recorded, correct and distinct", () => {
    const m = manifest();
    const actual = createHash("sha256").update(fixtureBytes()).digest("hex");
    expect(actual).toBe(m.fixture.sha256);
    expect(m.original.sha256).toBe(ORIGINAL_SOURCE_SHA256);
    expect(m.fixture.sha256).not.toBe(m.original.sha256);
    expect(m.fixture.bytes).toBe(fixtureBytes().byteLength);
  });

  it("contains exactly the 21 approved columns and none of the 11 excluded ones", () => {
    const header = new TextDecoder().decode(fixtureBytes()).split("\n")[0]?.split(",");
    expect(header).toEqual([...ROSTER_RETAINED_COLUMNS]);
    for (const column of ROSTER_EXCLUDED_COLUMNS) expect(header).not.toContain(column);
  });

  it("parses all 511 verified records with unique IDs and fully reconciled counts", async () => {
    const result = await parseRosterCsv(fixtureBytes());
    if (!result.ok) throw new Error(result.failure.message);
    expect(result.rowsRead).toBe(manifest().fixture.rows);
    expect(result.accepted).toHaveLength(511);
    expect(result.rejections).toEqual([]);
    expect(new Set(result.accepted.map((r) => r.acoId)).size).toBe(511);
    expect(isReconciled(countsOf(result))).toBe(true);
  });

  it("keeps duplicate names under different IDs as separate records (A2599/A2600, A5260/A5702)", async () => {
    const result = await parseRosterCsv(fixtureBytes());
    if (!result.ok) throw new Error("parse failed");
    const nameOf = (id: string) => {
      const cell = result.accepted
        .find((r) => r.acoId === id)
        ?.cells.find((c) => c.column === "aco_name")?.cell;
      return cell?.state === "present" ? cell.value : null;
    };
    expect(nameOf("A2599")).toBe(nameOf("A2600"));
    expect(nameOf("A5260")).toBe(nameOf("A5702"));
    expect(nameOf("A2599")).not.toBeNull();
  });

  it("is deterministic: parsing twice gives identical row hashes", async () => {
    const a = await parseRosterCsv(fixtureBytes());
    const b = await parseRosterCsv(fixtureBytes());
    if (!a.ok || !b.ok) throw new Error("parse failed");
    expect(a.accepted.map((r) => r.rowHash)).toEqual(b.accepted.map((r) => r.rowHash));
  });
});
