import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isDatasetKey, parseDatasetCsv } from "../domain/datasets";
import { parseParticipantsCsv } from "../domain/participants/parse";
import { PY2024_RETAINED, parsePy2024Csv } from "../domain/performance/py2024";
import { isReconciled } from "../domain/roster/parse";
import { bytesOf } from "./helpers";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const read = (p: string) => new Uint8Array(readFileSync(p));
const manifest = (p: string) => JSON.parse(readFileSync(p, "utf8"));

// A valid synthetic PY2024 row (not a real organization).
const goodRow: Record<string, string> = {
  ACO_ID: "A9001",
  N_AB: "12000",
  N_AB_Year_PY: "11800.5",
  EarnSaveLoss: "2500000",
  GenSaveLoss: "3000000",
  QualScore: "88.5",
  Perc_Dual: "12.25",
  Met_QPS: "1",
  Met_AltQPS: "-",
  AIP: "0",
  Current_Track: "EN",
  Risk_Model: "Two-Sided",
  Assign_Type: "Prospective",
  Agree_Type: "Renewal",
  Rev_Exp_Cat: "Low Revenue",
  N_PCP: "100",
  N_Spec: "50",
  N_NP: "20",
  N_PA: "10",
  N_FQHC: "0",
  N_RHC: "1",
  N_Hosp: "2",
};
const quote = (c: string) => (/[",\r\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c);
const py = (rows: Record<string, string>[], extraCols: Record<string, string> = {}) => {
  const cols = [...PY2024_RETAINED, ...Object.keys(extraCols)];
  return bytesOf(
    `${[cols.join(","), ...rows.map((r) => cols.map((c) => quote(r[c] ?? extraCols[c] ?? "")).join(","))].join("\n")}\n`,
  );
};
const okRecords = async (bytes: Uint8Array) => {
  const r = await parsePy2024Csv(bytes);
  if (!r.ok) throw new Error(`parse failed: ${r.failure.code}`);
  return r;
};
const cell = (rec: { cells: { column: string; cell: unknown }[] }, column: string) =>
  rec.cells.find((c) => c.column === column)?.cell;

describe("committed enrichment fixtures (real CMS data, allow-listed columns)", () => {
  it("PY2024 fixture: hash matches its manifest, original hash is the pinned CMS hash, 476/476 accepted", async () => {
    const bytes = read("fixtures/py2024/py2024.sanitized.csv");
    const m = manifest("fixtures/py2024/manifest.json");
    expect(sha(bytes)).toBe(m.fixture.sha256);
    expect(m.original.sha256).not.toBe(m.fixture.sha256);
    expect(m.original.sha256.startsWith("b32873e80634f122")).toBe(true); // DATA_SOURCES prefix
    const r = await okRecords(bytes);
    expect(r.counts).toEqual({
      rowsRead: 476,
      accepted: 476,
      rejected: 0,
      duplicate: 0,
      nonRecord: 0,
    });
    expect(isReconciled(r.counts)).toBe(true);
    const a2811 = r.records.find((x) => x.acoId === "A2811");
    expect(cell(a2811 as never, "N_AB")).toEqual({ state: "present", value: 28757 }); // DATA_SOURCES check #1
  });

  it("participants fixture: only two columns, accounting reconciles with the 41 documented duplicates", async () => {
    const bytes = read("fixtures/participants/participants.sanitized.csv");
    const m = manifest("fixtures/participants/manifest.json");
    expect(sha(bytes)).toBe(m.fixture.sha256);
    expect(m.fixture.columns).toEqual(["ACO_ID", "Par_LBN"]);
    expect(new TextDecoder().decode(bytes).split("\n")[0]).toBe("ACO_ID,Par_LBN");
    const r = await parseParticipantsCsv(bytes);
    if (!r.ok) throw new Error("must parse");
    expect(r.counts).toEqual({
      rowsRead: 15370,
      accepted: 15329,
      rejected: 0,
      duplicate: 41,
      nonRecord: 0,
    });
    expect(isReconciled(r.counts)).toBe(true);
    expect(r.records).toHaveLength(511);
    const names = (id: string) => {
      const c = r.records
        .find((x) => x.acoId === id)
        ?.cells.find((x) => x.column === "participant_names");
      return c?.cell.state === "present" ? (c.cell.value as string[]) : [];
    };
    expect(names("A1001")).toHaveLength(822);
    expect(names("A2811")).toHaveLength(2); // DATA_SOURCES check #1: "2 participants"
  });

  it("fixtures contain no email- or phone-shaped text", () => {
    for (const p of [
      "fixtures/py2024/py2024.sanitized.csv",
      "fixtures/participants/participants.sanitized.csv",
    ]) {
      const text = readFileSync(p, "utf8");
      expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(text).not.toMatch(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/);
    }
  });
});

describe("PY2024 parser", () => {
  it("parses typed cells with the documented value states and never coerces to zero", async () => {
    const r = await okRecords(
      py([
        { ...goodRow },
        { ...goodRow, ACO_ID: "A9002", N_AB: "*", EarnSaveLoss: "", Met_AltQPS: "1", N_PCP: "-" },
      ]),
    );
    const [a, b] = r.records;
    expect(cell(a as never, "Met_AltQPS")).toEqual({ state: "not_applicable", raw: "-" });
    expect(cell(a as never, "QualScore")).toEqual({ state: "present", value: 88.5 });
    expect(cell(a as never, "Risk_Model")).toEqual({ state: "present", value: "Two-Sided" });
    expect(cell(b as never, "N_AB")).toEqual({ state: "suppressed", raw: "*" });
    expect(cell(b as never, "EarnSaveLoss")).toEqual({ state: "missing" });
    expect(cell(b as never, "N_PCP")).toEqual({ state: "unclassified", raw: "-" }); // "-" only defined for some columns
  });

  it("preserves signed money and keeps negative results negative", async () => {
    const r = await okRecords(py([{ ...goodRow, EarnSaveLoss: "-1234567" }]));
    expect(cell(r.records[0] as never, "EarnSaveLoss")).toEqual({
      state: "present",
      value: -1234567,
    });
  });

  it("an unrecognised category is preserved as unclassified, not guessed and not a rejection", async () => {
    const r = await okRecords(py([{ ...goodRow, Current_Track: "ZZ" }]));
    expect(cell(r.records[0] as never, "Current_Track")).toEqual({
      state: "unclassified",
      raw: "ZZ",
    });
    expect(r.counts.rejected).toBe(0);
  });

  it("rejects a record with a malformed number, bad flag or out-of-range percent (fail closed)", async () => {
    for (const bad of [
      { N_AB: "12k" },
      { Met_QPS: "yes" },
      { QualScore: "140" },
      { EarnSaveLoss: "1e9" },
    ]) {
      const r = await okRecords(py([{ ...goodRow, ...bad }]));
      expect(r.counts).toMatchObject({ accepted: 0, rejected: 1 });
      expect(r.rejections[0]?.issues[0]?.column).toBe(Object.keys(bad)[0]);
    }
  });

  it("collapses exact duplicates, rejects conflicting duplicates, separates blank rows", async () => {
    const r = await okRecords(
      py([
        { ...goodRow },
        { ...goodRow },
        { ...goodRow, ACO_ID: "A9003" },
        { ...goodRow, ACO_ID: "A9003", N_AB: "5" },
        Object.fromEntries(PY2024_RETAINED.map((c) => [c, ""])),
      ]),
    );
    expect(r.counts).toEqual({ rowsRead: 5, accepted: 1, rejected: 2, duplicate: 1, nonRecord: 1 });
    expect(isReconciled(r.counts)).toBe(true);
    expect(r.rejections.every((x) => x.issues[0]?.reason === "conflicting_duplicate_id")).toBe(
      true,
    );
  });

  it("fails safely on malformed CSV, a missing required column and bad encoding", async () => {
    const malformed = await parsePy2024Csv(
      bytesOf(`${PY2024_RETAINED.join(",")}\nA9001,"never closed\n`),
    );
    expect(malformed).toMatchObject({ ok: false, failure: { code: "malformed_csv" } });
    const noCol = await parsePy2024Csv(
      bytesOf(`${PY2024_RETAINED.filter((c) => c !== "N_AB").join(",")}\n`),
    );
    expect(noCol).toMatchObject({
      ok: false,
      failure: { code: "missing_required_columns", columns: ["N_AB"] },
    });
    expect(await parsePy2024Csv(new Uint8Array([0xff, 0xfe, 0x41]))).toMatchObject({
      ok: false,
      failure: { code: "invalid_encoding" },
    });
  });

  it("discards every column that is not allow-listed (marker values never reach a record)", async () => {
    const MARKER = "SYNTHETIC-EXTRA-COLUMN";
    const r = await okRecords(
      py([{ ...goodRow }], { Some_Unlisted_Column: MARKER, ACO_Exec_Email: MARKER }),
    );
    expect(JSON.stringify(r)).not.toContain(MARKER);
    expect(r.records[0]?.cells.map((c) => c.column)).toEqual([...PY2024_RETAINED]);
  });
});

describe("participants parser", () => {
  const csv = (rows: string[][], header = "ACO_ID ,Par_LBN,ACO_Exec_Email,ACO_Exec_Phone") =>
    bytesOf(`${[header, ...rows.map((r) => r.map(quote).join(","))].join("\n")}\n`);

  it("trims header names (the real file has 'ACO_ID '), groups per ACO, sorts and de-duplicates", async () => {
    const r = await parseParticipantsCsv(
      csv([
        ["A1001", "Zeta Clinic", "x", "y"],
        ["A1001", "Alpha Clinic", "x", "y"],
        ["A1001", "Alpha Clinic", "x", "y"],
        ["A1002", "Solo Practice", "x", "y"],
      ]),
    );
    if (!r.ok) throw new Error("must parse");
    expect(r.counts).toEqual({ rowsRead: 4, accepted: 3, rejected: 0, duplicate: 1, nonRecord: 0 });
    const names = r.records[0]?.cells.find((c) => c.column === "participant_names")?.cell;
    expect(names).toEqual({ state: "present", value: ["Alpha Clinic", "Zeta Clinic"] });
  });

  it("never reads or keeps any other column: contact-field markers never appear in the result", async () => {
    const MARKER = "SYNTHETIC-CONTACT-VALUE";
    const r = await parseParticipantsCsv(csv([["A1001", "Alpha Clinic", MARKER, MARKER]]));
    expect(JSON.stringify(r)).not.toContain(MARKER);
  });

  it("rejects invalid IDs and blank names (fail closed) and reports only a safe ID token", async () => {
    const r = await parseParticipantsCsv(
      csv([
        ["not-an-id!", "Name", "", ""],
        ["A1003", "", "", ""],
      ]),
    );
    if (!r.ok) throw new Error("must parse");
    expect(r.counts.rejected).toBe(2);
    expect(r.rejections.map((x) => x.issues[0]?.reason)).toEqual([
      "aco_id_invalid",
      "participant_name_blank",
    ]);
    expect(JSON.stringify(r.rejections)).not.toContain("not-an-id!");
  });

  it("requires ACO_ID and Par_LBN", async () => {
    expect(await parseParticipantsCsv(bytesOf("ACO_ID,Other\nA1001,x\n"))).toMatchObject({
      ok: false,
      failure: { code: "missing_required_columns", columns: ["Par_LBN"] },
    });
  });
});

describe("dataset dispatch", () => {
  it("recognises exactly the three dataset keys", () => {
    for (const k of ["mssp_roster", "mssp_py2024_results", "mssp_participants"])
      expect(isDatasetKey(k)).toBe(true);
    expect(isDatasetKey("mssp_py2025_results")).toBe(false);
  });
  it("normalizes the roster result to the same shape", async () => {
    const r = await parseDatasetCsv(
      "mssp_roster",
      read("fixtures/roster/mssp-roster-2026.sanitized.csv"),
    );
    if (!r.ok) throw new Error("must parse");
    expect(r.counts.accepted).toBe(511);
    expect(r.records).toHaveLength(511);
  });
});
