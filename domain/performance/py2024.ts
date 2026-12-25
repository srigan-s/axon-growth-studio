import { readCsv, safeIdToken } from "../dataset/csv";
import type { DatasetParseResult, DatasetRecord } from "../dataset/types";
import { sha256Hex } from "../hash";
import { normalizeAcoId } from "../identity";
import type { RejectionIssue, RosterRejection } from "../roster/parse";
import { type Cell, type CellValue, invalid, missing, notApplicable, present } from "../values";

export const PY2024_DATASET_KEY = "mssp_py2024_results";
export const PY2024_PARSER_VERSION = "mssp_py2024_results/2024-v1";
export const PY2024_PERIOD = { start: "2024-01-01", end: "2024-12-31", label: "PY2024" } as const;

/**
 * Retained columns of the corrected PY2024 Financial and Quality Results (DATA_SOURCES "Performance
 * results prepared contract"; dictionary dated 2025-09-25, VERIFIED for these fields). Everything else
 * in the 189-column file is discarded at parse time. Units: money = USD (INFERRED from dictionary
 * wording, DATA_SOURCES open item 4), percent = 0-100 (PY2024 only; never compare with PY2025).
 */
export const PY2024_COLUMNS = {
  ACO_ID: { kind: "id" },
  N_AB: { kind: "count" },
  N_AB_Year_PY: { kind: "decimal" },
  EarnSaveLoss: { kind: "money" },
  GenSaveLoss: { kind: "money" },
  QualScore: { kind: "percent" },
  Perc_Dual: { kind: "percent" },
  Met_QPS: { kind: "flag" },
  Met_AltQPS: { kind: "flag", dash: "not_applicable" },
  AIP: { kind: "flag" },
  Current_Track: { kind: "enum", values: ["A", "B", "C", "D", "E", "EN"] },
  Risk_Model: { kind: "enum", values: ["One-Sided", "Two-Sided"] },
  Assign_Type: { kind: "enum", values: ["Prospective", "Retrospective"] },
  Agree_Type: { kind: "enum", values: ["Initial", "Renewal", "Re-entering"] },
  Rev_Exp_Cat: { kind: "enum", values: ["High Revenue", "Low Revenue"] },
  N_PCP: { kind: "count" },
  N_Spec: { kind: "count" },
  N_NP: { kind: "count" },
  N_PA: { kind: "count" },
  N_FQHC: { kind: "count" },
  N_RHC: { kind: "count" },
  N_Hosp: { kind: "count" },
} as const;

export type Py2024Column = keyof typeof PY2024_COLUMNS;
export const PY2024_RETAINED = Object.keys(PY2024_COLUMNS) as Py2024Column[];

type ColumnSpec = (typeof PY2024_COLUMNS)[Py2024Column];

const MAX_FILE_BYTES = 2_000_000;
const ISSUE_CAP = 8;

function parseCell(spec: ColumnSpec, rawInput: string): Cell {
  const raw = rawInput.trim();
  if (raw === "") return missing();
  // PY2024 dictionary: "*" = suppressed by CMS cell-size policy; "-" is defined per column.
  if (raw === "*") return { state: "suppressed", raw };
  if (raw === "-") {
    return "dash" in spec && spec.dash === "not_applicable"
      ? notApplicable(raw)
      : { state: "unclassified", raw };
  }
  switch (spec.kind) {
    case "count":
      return /^\d{1,9}$/.test(raw) ? present(Number(raw)) : invalid(raw, "not_a_count");
    case "decimal":
      return /^\d{1,9}(\.\d+)?$/.test(raw) ? present(Number(raw)) : invalid(raw, "not_a_decimal");
    case "money":
      return /^-?\d{1,13}(\.\d+)?$/.test(raw) ? present(Number(raw)) : invalid(raw, "not_money");
    case "percent": {
      if (!/^\d{1,3}(\.\d+)?$/.test(raw)) return invalid(raw, "not_a_percent");
      const value = Number(raw);
      return value <= 100 ? present(value) : invalid(raw, "percent_out_of_range");
    }
    case "flag":
      return raw === "0"
        ? present(false)
        : raw === "1"
          ? present(true)
          : invalid(raw, "flag_not_0_or_1");
    case "enum": {
      const values: readonly string[] = spec.values;
      // An unrecognised category is preserved, not guessed at and not a reason to reject the file.
      return values.includes(raw) ? present(raw) : { state: "unclassified", raw };
    }
    case "id":
      return missing();
  }
}

export async function parsePy2024Csv(bytes: Uint8Array): Promise<DatasetParseResult> {
  const table = await readCsv(bytes, { maxBytes: MAX_FILE_BYTES, required: PY2024_RETAINED });
  if (!table.ok) return table;
  const { index, dataRows, headerColumns } = table;

  const valid: DatasetRecord[] = [];
  const rejections: RosterRejection[] = [];
  let nonRecords = 0;
  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i] ?? [];
    const rowNumber = i + 1;
    if (row.every((cell) => cell.trim() === "")) {
      nonRecords += 1;
      continue;
    }
    const idRaw = row[index.get("ACO_ID") ?? -1] ?? "";
    if (row.length !== headerColumns.length) {
      rejections.push({
        rowNumber,
        acoId: safeIdToken(idRaw),
        issues: [{ column: null, reason: "column_count_mismatch" }],
      });
      continue;
    }
    const acoId = normalizeAcoId(idRaw);
    const cells = PY2024_RETAINED.map((column) => {
      if (column === "ACO_ID") {
        return {
          column,
          cell: acoId ? present(acoId) : invalid(idRaw, "aco_id_invalid"),
        };
      }
      return {
        column,
        cell: parseCell(PY2024_COLUMNS[column], row[index.get(column) ?? -1] ?? ""),
      };
    });
    const issues: RejectionIssue[] = cells.flatMap(({ column, cell }) =>
      cell.state === "invalid" ? [{ column, reason: cell.reason }] : [],
    );
    if (issues.length > 0 || !acoId) {
      rejections.push({ rowNumber, acoId: safeIdToken(idRaw), issues: issues.slice(0, ISSUE_CAP) });
      continue;
    }
    valid.push({ rowNumber, acoId, rowHash: await sha256Hex(JSON.stringify(cells)), cells });
  }
  return collapseKeyed(valid, rejections, nonRecords, dataRows.length, table.schemaHash);
}

/** Exact duplicates collapse (counted); the same ID with different content rejects every row. */
export function collapseKeyed(
  valid: DatasetRecord[],
  rejections: RosterRejection[],
  nonRecords: number,
  rowsRead: number,
  schemaHash: string,
): DatasetParseResult {
  const byId = new Map<string, DatasetRecord[]>();
  for (const record of valid) byId.set(record.acoId, [...(byId.get(record.acoId) ?? []), record]);
  const accepted: DatasetRecord[] = [];
  let duplicates = 0;
  for (const records of byId.values()) {
    const first = records[0];
    if (!first) continue;
    if (records.every((record) => record.rowHash === first.rowHash)) {
      accepted.push(first);
      duplicates += records.length - 1;
    } else {
      for (const record of records) {
        rejections.push({
          rowNumber: record.rowNumber,
          acoId: safeIdToken(record.acoId),
          issues: [{ column: "ACO_ID", reason: "conflicting_duplicate_id" }],
        });
      }
    }
  }
  accepted.sort((a, b) => a.rowNumber - b.rowNumber);
  rejections.sort((a, b) => a.rowNumber - b.rowNumber);
  const rejectedRows = new Set(rejections.map((r) => r.rowNumber)).size;
  return {
    ok: true,
    schemaHash,
    counts: {
      rowsRead,
      accepted: accepted.length,
      rejected: rejectedRows,
      duplicate: duplicates,
      nonRecord: nonRecords,
    },
    records: accepted,
    rejections,
  };
}

export type { CellValue };
