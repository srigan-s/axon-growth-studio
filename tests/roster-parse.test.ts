import { describe, expect, it } from "vitest";
import { ROSTER_EXCLUDED_COLUMNS, ROSTER_RETAINED_COLUMNS } from "../domain/roster/columns";
import { countsOf, isReconciled, parseRosterCsv } from "../domain/roster/parse";
import { bytesOf, toCsv, validRow } from "./helpers";

async function ok(text: string) {
  const result = await parseRosterCsv(bytesOf(text));
  if (!result.ok) throw new Error(`expected ok, got ${result.failure.code}`);
  return result;
}

describe("roster parser: accepted shapes", () => {
  it("accepts BOM, CRLF, padded and non-padded and ISO dates", async () => {
    const csv = `﻿${toCsv(
      [
        validRow({
          aco_id: "A9001",
          initial_start_date: "01/01/2016",
          current_start_date: "1/1/2025",
        }),
        validRow({
          aco_id: "A9002",
          initial_start_date: "2016-01-01",
          current_start_date: "12/31/2026",
        }),
      ],
      ROSTER_RETAINED_COLUMNS,
      "\r\n",
    )}`;
    const result = await ok(csv);
    expect(result.accepted).toHaveLength(2);
    expect(result.rejections).toEqual([]);
  });

  it("handles quoted names with commas, quotes and embedded newlines", async () => {
    const tricky = 'Smith, Jones & "Co"\nPartners';
    const result = await ok(toCsv([validRow({ aco_name: tricky })]));
    const name = result.accepted[0]?.cells.find((c) => c.column === "aco_name")?.cell;
    expect(name).toEqual({ state: "present", value: tricky });
  });

  it("maps N/A track level to not_applicable only when the basic track is off", async () => {
    const result = await ok(
      toCsv([
        validRow({
          aco_id: "A9003",
          basic_track: "0",
          basic_track_level: "N/A",
          enhanced_track: "1",
        }),
      ]),
    );
    const level = result.accepted[0]?.cells.find((c) => c.column === "basic_track_level")?.cell;
    expect(level).toEqual({ state: "not_applicable", raw: "N/A" });
  });

  it("treats a blank website as missing and accepts bare hosts", async () => {
    const result = await ok(
      toCsv([
        validRow({ aco_id: "A9004", aco_public_reporting_website: "" }),
        validRow({ aco_id: "A9005", aco_public_reporting_website: "www.example.org/about-us/" }),
      ]),
    );
    const site = (i: number) =>
      result.accepted[i]?.cells.find((c) => c.column === "aco_public_reporting_website")?.cell;
    expect(site(0)).toEqual({ state: "missing" });
    expect(site(1)?.state).toBe("present");
  });

  it("drops excluded contact columns at parse time: no excluded value appears anywhere in the result", async () => {
    const columns = [...ROSTER_RETAINED_COLUMNS, ...ROSTER_EXCLUDED_COLUMNS];
    const marker = "SYNTHETIC-EXCLUDED-VALUE";
    const row = validRow();
    for (const column of ROSTER_EXCLUDED_COLUMNS) row[column] = `${marker}-${column}`;
    const result = await ok(toCsv([row], columns));
    expect(result.ignoredColumns).toBe(11);
    expect(JSON.stringify(result)).not.toContain(marker);
    expect(result.accepted).toHaveLength(1);
  });

  it("ignores unknown extra columns but includes them in the schema hash", async () => {
    const base = await ok(toCsv([validRow()]));
    const extra = await ok(
      toCsv(
        [{ ...validRow(), brand_new_column: "x" }],
        [...ROSTER_RETAINED_COLUMNS, "brand_new_column"],
      ),
    );
    expect(extra.accepted).toHaveLength(1);
    expect(extra.schemaHash).not.toBe(base.schemaHash);
  });
});

describe("roster parser: rejection and fail-closed behaviour", () => {
  const cases: [string, Record<string, string>, string, string][] = [
    ["invalid ACO ID", { aco_id: "B1234" }, "aco_id", "aco_id_invalid"],
    ["missing ACO ID", { aco_id: "" }, "aco_id", "aco_id_missing"],
    [
      "unparseable date",
      { current_start_date: "2026-13-40" },
      "current_start_date",
      "date_unparseable",
    ],
    [
      "impossible calendar date",
      { initial_start_date: "02/30/2020" },
      "initial_start_date",
      "date_unparseable",
    ],
    ["flag outside 0/1", { aim: "2" }, "aim", "flag_not_0_or_1"],
    ["blank flag", { aip: "" }, "aip", undefined as never],
    [
      "bad service area",
      { aco_service_area: "Arizona" },
      "aco_service_area",
      "service_area_format",
    ],
    ["blank name", { aco_name: "  " }, "aco_name", "name_blank"],
    [
      "non-positive agreement period",
      { agreement_period_num: "0" },
      "agreement_period_num",
      "agreement_period_not_positive_int",
    ],
    [
      "N/A level with basic track on",
      { basic_track: "1", basic_track_level: "N/A" },
      "basic_track_level",
      "track_level_na_with_basic_track",
    ],
    ["unknown level", { basic_track_level: "Z" }, "basic_track_level", "track_level_unknown"],
    [
      "dangerous website scheme",
      { aco_public_reporting_website: "javascript:alert(1)" },
      "aco_public_reporting_website",
      "website_scheme_not_allowed",
    ],
  ];

  for (const [label, overrides, column, reason] of cases) {
    if (reason === undefined) continue;
    it(`rejects the record: ${label}`, async () => {
      const result = await ok(toCsv([validRow(overrides)]));
      expect(result.accepted).toHaveLength(0);
      expect(result.rejections).toHaveLength(1);
      expect(result.rejections[0]?.issues).toContainEqual({ column, reason });
      expect(isReconciled(countsOf(result))).toBe(true);
    });
  }

  it("a blank flag is stored as missing, not zero, and rejects nothing", async () => {
    const result = await ok(toCsv([validRow({ aip: "" })]));
    const aip = result.accepted[0]?.cells.find((c) => c.column === "aip")?.cell;
    expect(aip).toEqual({ state: "missing" });
  });

  it("rejection records never echo free text from a bad ID cell", async () => {
    const result = await ok(
      toCsv([validRow({ aco_id: ["Jane Q. Public", "(555)", "123", "4567"].join(" ") })]),
    );
    expect(result.rejections[0]?.acoId).toBeNull();
    expect(JSON.stringify(result.rejections)).not.toContain("Jane");
  });

  it("collapses exact duplicate rows and counts them", async () => {
    const row = validRow({ aco_id: "A9010" });
    const result = await ok(toCsv([row, { ...row }, validRow({ aco_id: "A9011" })]));
    expect(result.accepted.map((r) => r.acoId)).toEqual(["A9010", "A9011"]);
    expect(countsOf(result)).toEqual({
      rowsRead: 3,
      accepted: 2,
      rejected: 0,
      duplicate: 1,
      nonRecord: 0,
    });
  });

  it("rejects BOTH rows when one ID has conflicting content", async () => {
    const result = await ok(
      toCsv([
        validRow({ aco_id: "A9020", aco_name: "One" }),
        validRow({ aco_id: "A9020", aco_name: "Two" }),
      ]),
    );
    expect(result.accepted).toHaveLength(0);
    expect(result.rejections).toHaveLength(2);
    expect(result.rejections.every((r) => r.issues[0]?.reason === "conflicting_duplicate_id")).toBe(
      true,
    );
    expect(isReconciled(countsOf(result))).toBe(true);
  });

  it("counts blank rows as non-record artifacts, distinct from invalid records", async () => {
    const text = `${toCsv([validRow({ aco_id: "A9030" })])}\n${",".repeat(ROSTER_RETAINED_COLUMNS.length - 1)}\n`;
    const result = await ok(text);
    expect(result.nonRecords).toBe(2);
    expect(result.rejections).toEqual([]);
    expect(isReconciled(countsOf(result))).toBe(true);
  });

  it("rejects a row with the wrong number of cells", async () => {
    const header = ROSTER_RETAINED_COLUMNS.join(",");
    const result = await ok(`${header}\nA9040,only,three\n`);
    expect(result.rejections[0]?.issues[0]?.reason).toBe("column_count_mismatch");
  });

  const failures: [string, string | Uint8Array, string][] = [
    [
      "malformed quoting (unterminated quote)",
      `${ROSTER_RETAINED_COLUMNS.join(",")}\nA9050,"never closed,1\n`,
      "malformed_csv",
    ],
    [
      "stray quote inside an unquoted field",
      `${ROSTER_RETAINED_COLUMNS.join(",")}\nA9051,bad"quote,1\n`,
      "malformed_csv",
    ],
    ["empty file", "", "empty_file"],
    ["header only blank", "\n", "empty_file"],
    ["duplicate header", `aco_id,aco_id\nA9060,A9060\n`, "duplicate_header"],
    [
      "missing required column",
      toCsv(
        [validRow()],
        ROSTER_RETAINED_COLUMNS.filter((c) => c !== "aip"),
      ),
      "missing_required_columns",
    ],
    ["invalid UTF-8", new Uint8Array([0x61, 0xc3, 0x28, 0x0a]), "invalid_encoding"],
  ];
  for (const [label, input, code] of failures) {
    it(`fails the whole import safely: ${label}`, async () => {
      const bytes = typeof input === "string" ? bytesOf(input) : input;
      const result = await parseRosterCsv(bytes);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.failure.code).toBe(code);
        expect(result.failure.message).not.toContain("never closed");
      }
    });
  }

  it("reports missing column names (public schema names only)", async () => {
    const result = await parseRosterCsv(
      bytesOf(
        toCsv(
          [validRow()],
          ROSTER_RETAINED_COLUMNS.filter((c) => c !== "aip"),
        ),
      ),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure.columns).toEqual(["aip"]);
  });
});
