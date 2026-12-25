import { parse } from "csv-parse/browser/esm/sync";
import { sha256Hex } from "../hash";
import type { RosterFailureCode } from "../roster/parse";

export type CsvFailure = {
  ok: false;
  failure: { code: RosterFailureCode; message: string; columns?: string[] };
};

export type CsvTable = {
  ok: true;
  /** Trimmed header names (CMS headers can carry stray spaces, e.g. "ACO_ID "). */
  headerColumns: string[];
  index: Map<string, number>;
  schemaHash: string;
  dataRows: string[][];
};

const MAX_RECORD_BYTES = 65_536;

/** Shared, content-safe CSV reading: decoding, BOM, malformed quoting, header checks. */
export async function readCsv(
  bytes: Uint8Array,
  options: { maxBytes: number; required: readonly string[] },
): Promise<CsvTable | CsvFailure> {
  if (bytes.byteLength === 0) {
    return { ok: false, failure: { code: "empty_file", message: "The file is empty." } };
  }
  if (bytes.byteLength > options.maxBytes) {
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
  const missingColumns = options.required.filter((column) => !headerColumns.includes(column));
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
  return {
    ok: true,
    headerColumns,
    index: new Map(headerColumns.map((name, position) => [name, position])),
    schemaHash: await sha256Hex(headerColumns.join("\u001f")),
    dataRows: rows.slice(1),
  };
}

export function safeIdToken(raw: string): string | null {
  const text = raw.trim();
  return /^[A-Za-z0-9_-]{1,12}$/.test(text) ? text : null;
}
