import { parse } from "csv-parse/browser/esm/sync";
import { parseSourceDate } from "../dates";
import { sha256Hex } from "../hash";
import { normalizeAcoId } from "../identity";
import { type Cell, invalid, missing, notApplicable, present } from "../values";
import { ROSTER_FLAG_COLUMNS, ROSTER_RETAINED_COLUMNS, type RosterColumn } from "./columns";
import { checkWebsite } from "./website";

export type RosterCell = { column: RosterColumn; cell: Cell };

export type RosterRecord = {
  rowNumber: number;
  acoId: string;
  rowHash: string;
  cells: RosterCell[];
};

export type RejectionIssue = { column: string | null; reason: string };

export type RosterRejection = {
  rowNumber: number;
  /** Only set when the raw value is a short alphanumeric token; never free text. */
  acoId: string | null;
  issues: RejectionIssue[];
};

export type RosterFailureCode =
  | "invalid_encoding"
  | "empty_file"
  | "malformed_csv"
  | "duplicate_header"
  | "missing_required_columns";

export type RosterParseResult =
  | {
      ok: true;
      schemaHash: string;
      headerColumns: string[];
      ignoredColumns: number;
      rowsRead: number;
      nonRecords: number;
      duplicates: number;
      accepted: RosterRecord[];
      rejections: RosterRejection[];
    }
  | { ok: false; failure: { code: RosterFailureCode; message: string; columns?: string[] } };

const MAX_FILE_BYTES = 5_000_000;
const MAX_RECORD_BYTES = 65_536;
const ISSUE_CAP = 8;

function parseFlag(raw: string): Cell {
  const text = raw.trim();
  if (text === "") return missing();
  if (text === "0") return present(false);
  if (text === "1") return present(true);
  return invalid(raw, "flag_not_0_or_1");
}

function parseServiceArea(raw: string): Cell {
  const text = raw.trim();
  if (text === "") return missing();
  if (!/^[A-Z]{2}(, ?[A-Z]{2})*$/.test(text)) return invalid(raw, "service_area_format");
  return present(text.split(/,\s*/));
}

function parseDate(raw: string): Cell {
  if (raw.trim() === "") return missing();
  const iso = parseSourceDate(raw);
  return iso ? present(iso) : invalid(raw, "date_unparseable");
}

function parsePeriod(raw: string): Cell {
  const text = raw.trim();
  if (text === "") return missing();
  if (!/^\d{1,2}$/.test(text) || Number(text) < 1)
    return invalid(raw, "agreement_period_not_positive_int");
  return present(Number(text));
}

function parseRow(values: Record<RosterColumn, string>): RosterCell[] {
  const cells = new Map<RosterColumn, Cell>();
  const name = values.aco_name.trim();
  cells.set(
    "aco_name",
    name === ""
      ? invalid(values.aco_name, "name_blank")
      : name.length > 200
        ? invalid(name, "name_too_long")
        : present(name),
  );
  cells.set("aco_service_area", parseServiceArea(values.aco_service_area));
  cells.set("agreement_period_num", parsePeriod(values.agreement_period_num));
  cells.set("initial_start_date", parseDate(values.initial_start_date));
  cells.set("current_start_date", parseDate(values.current_start_date));
  for (const column of ROSTER_FLAG_COLUMNS) cells.set(column, parseFlag(values[column]));

  const basicTrack = cells.get("basic_track");
  const basicOn = basicTrack?.state === "present" && basicTrack.value === true;
  const levelRaw = values.basic_track_level.trim();
  if (levelRaw === "")
    cells.set("basic_track_level", basicOn ? invalid("", "track_level_missing") : missing());
  else if (levelRaw === "N/A") {
    cells.set(
      "basic_track_level",
      basicOn ? invalid(levelRaw, "track_level_na_with_basic_track") : notApplicable(levelRaw),
    );
  } else if (/^[A-E]$/.test(levelRaw)) {
    cells.set(
      "basic_track_level",
      basicOn ? present(levelRaw) : invalid(levelRaw, "track_level_without_basic_track"),
    );
  } else cells.set("basic_track_level", invalid(levelRaw, "track_level_unknown"));

  const site = values.aco_public_reporting_website.trim();
  if (site === "") cells.set("aco_public_reporting_website", missing());
  else {
    const check = checkWebsite(site);
    cells.set(
      "aco_public_reporting_website",
      check.ok ? present(site) : invalid(site, check.reason),
    );
  }

  // The key is validated by the caller; keep it first for deterministic hashing.
  const id = normalizeAcoId(values.aco_id);
  cells.set("aco_id", id ? present(id) : invalid(values.aco_id, "aco_id_invalid"));
  return ROSTER_RETAINED_COLUMNS.map((column) => ({
    column,
    cell: cells.get(column) ?? missing(),
  }));
}

function safeIdToken(raw: string): string | null {
  const text = raw.trim();
  return /^[A-Za-z0-9_-]{1,12}$/.test(text) ? text : null;
}

export async function parseRosterCsv(bytes: Uint8Array): Promise<RosterParseResult> {
  if (bytes.byteLength === 0) {
    return { ok: false, failure: { code: "empty_file", message: "The file is empty." } };
  }
  if (bytes.byteLength > MAX_FILE_BYTES) {
    return {
      ok: false,
      failure: { code: "malformed_csv", message: "File exceeds the size limit." },
    };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return {
      ok: false,
      failure: { code: "invalid_encoding", message: "The file is not valid UTF-8." },
    };
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  let rows: string[][];
  try {
    rows = parse(text, {
      relax_column_count: true,
      skip_empty_lines: false,
      max_record_size: MAX_RECORD_BYTES,
    }) as string[][];
  } catch (error) {
    // Report only the parser's error code and line, never the offending content.
    const code = (error as { code?: string }).code ?? "CSV_ERROR";
    const line = (error as { lines?: number }).lines;
    return {
      ok: false,
      failure: {
        code: "malformed_csv",
        message: `CSV could not be parsed (${code}${line ? ` near line ${line}` : ""}).`,
      },
    };
  }

  const header = rows[0];
  if (!header || header.every((name) => name.trim() === "")) {
    return { ok: false, failure: { code: "empty_file", message: "The file has no header row." } };
  }
  const headerColumns = header.map((name) => name.trim());
  if (new Set(headerColumns).size !== headerColumns.length) {
    return { ok: false, failure: { code: "duplicate_header", message: "Duplicate column names." } };
  }
  const missingColumns = ROSTER_RETAINED_COLUMNS.filter(
    (column) => !headerColumns.includes(column),
  );
  if (missingColumns.length > 0) {
    return {
      ok: false,
      failure: {
        code: "missing_required_columns",
        message: "Required columns are missing.",
        columns: [...missingColumns],
      },
    };
  }
  const index = new Map(headerColumns.map((name, position) => [name, position]));
  const schemaHash = await sha256Hex(headerColumns.join("\u001f"));

  const dataRows = rows.slice(1);
  const valid: RosterRecord[] = [];
  const rejections: RosterRejection[] = [];
  let nonRecords = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i] ?? [];
    const rowNumber = i + 1;
    if (row.every((cell) => cell.trim() === "")) {
      nonRecords += 1;
      continue;
    }
    const idRaw = row[index.get("aco_id") ?? -1] ?? "";
    if (row.length !== headerColumns.length) {
      rejections.push({
        rowNumber,
        acoId: safeIdToken(idRaw),
        issues: [{ column: null, reason: "column_count_mismatch" }],
      });
      continue;
    }
    const values = Object.fromEntries(
      ROSTER_RETAINED_COLUMNS.map((column) => [column, row[index.get(column) ?? -1] ?? ""]),
    ) as Record<RosterColumn, string>;
    const cells = parseRow(values);
    const issues: RejectionIssue[] = [];
    for (const { column, cell } of cells) {
      if (cell.state === "invalid") issues.push({ column, reason: cell.reason });
    }
    if (idRaw.trim() === "") {
      issues.splice(0, issues.length, { column: "aco_id", reason: "aco_id_missing" });
    }
    if (issues.length > 0) {
      rejections.push({
        rowNumber,
        acoId: safeIdToken(idRaw),
        issues: issues.slice(0, ISSUE_CAP),
      });
      continue;
    }
    const idCell = cells.find((entry) => entry.column === "aco_id")?.cell;
    const acoId = idCell?.state === "present" ? String(idCell.value) : "";
    const rowHash = await sha256Hex(JSON.stringify(cells));
    valid.push({ rowNumber, acoId, rowHash, cells });
  }

  // Exact duplicates collapse (counted); same ID with different content is a conflict (all rejected).
  const byId = new Map<string, RosterRecord[]>();
  for (const record of valid) {
    const list = byId.get(record.acoId);
    if (list) list.push(record);
    else byId.set(record.acoId, [record]);
  }
  const accepted: RosterRecord[] = [];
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
          issues: [{ column: "aco_id", reason: "conflicting_duplicate_id" }],
        });
      }
    }
  }
  accepted.sort((a, b) => a.rowNumber - b.rowNumber);
  rejections.sort((a, b) => a.rowNumber - b.rowNumber);

  return {
    ok: true,
    schemaHash,
    headerColumns,
    ignoredColumns: headerColumns.length - ROSTER_RETAINED_COLUMNS.length,
    rowsRead: dataRows.length,
    nonRecords,
    duplicates,
    accepted,
    rejections,
  };
}

export type ImportCounts = {
  rowsRead: number;
  accepted: number;
  rejected: number;
  duplicate: number;
  nonRecord: number;
};

/** accepted, rejected, duplicate and nonRecord are mutually exclusive and sum to rowsRead. */
export function isReconciled(counts: ImportCounts): boolean {
  return (
    counts.accepted + counts.rejected + counts.duplicate + counts.nonRecord === counts.rowsRead
  );
}

export function countsOf(result: Extract<RosterParseResult, { ok: true }>): ImportCounts {
  const rejectedRows = new Set(result.rejections.map((r) => r.rowNumber)).size;
  return {
    rowsRead: result.rowsRead,
    accepted: result.accepted.length,
    rejected: rejectedRows,
    duplicate: result.duplicates,
    nonRecord: result.nonRecords,
  };
}
