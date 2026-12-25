import { readCsv, safeIdToken } from "../dataset/csv";
import type { DatasetParseResult, DatasetRecord } from "../dataset/types";
import { sha256Hex } from "../hash";
import { normalizeAcoId } from "../identity";
import type { RosterRejection } from "../roster/parse";
import { present } from "../values";

export const PARTICIPANTS_DATASET_KEY = "mssp_participants";
export const PARTICIPANTS_PARSER_VERSION = "mssp_participants/2026-v1";
export const PARTICIPANTS_PERIOD = {
  start: "2026-01-01",
  end: "2026-12-31",
  label: "2026",
} as const;

/**
 * Only these two columns are ever read. Every other column of the CMS file (repeated ACO attributes
 * and personal contact fields) is discarded at parse time and never inspected, stored or logged.
 */
export const PARTICIPANTS_RETAINED = ["ACO_ID", "Par_LBN"] as const;

const MAX_FILE_BYTES = 8_000_000;
const MAX_NAME_LENGTH = 300;
const MAX_NAMES_PER_ACO = 2_000;

/**
 * One staged record per ACO holding its sorted, de-duplicated participant legal business names.
 * These are legal-name records: NOT verified unique practices or sites (QUALIFICATION_POLICY 7).
 * Accounting is per source row: accepted = unique ACO/name pairs, duplicate = exact repeats.
 */
export async function parseParticipantsCsv(bytes: Uint8Array): Promise<DatasetParseResult> {
  const table = await readCsv(bytes, { maxBytes: MAX_FILE_BYTES, required: PARTICIPANTS_RETAINED });
  if (!table.ok) return table;
  const { index, dataRows } = table;
  const idCol = index.get("ACO_ID") ?? -1;
  const nameCol = index.get("Par_LBN") ?? -1;
  const width = table.headerColumns.length;

  const rejections: RosterRejection[] = [];
  const byAco = new Map<string, { firstRow: number; names: Set<string> }>();
  let nonRecords = 0;
  let duplicates = 0;
  let acceptedRows = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i] ?? [];
    const rowNumber = i + 1;
    if (row.every((cell) => cell.trim() === "")) {
      nonRecords += 1;
      continue;
    }
    const idRaw = row[idCol] ?? "";
    if (row.length !== width) {
      rejections.push({
        rowNumber,
        acoId: safeIdToken(idRaw),
        issues: [{ column: null, reason: "column_count_mismatch" }],
      });
      continue;
    }
    const acoId = normalizeAcoId(idRaw);
    const name = (row[nameCol] ?? "").trim();
    const issues = [
      ...(acoId ? [] : [{ column: "ACO_ID", reason: "aco_id_invalid" }]),
      ...(name === "" ? [{ column: "Par_LBN", reason: "participant_name_blank" }] : []),
      ...(name.length > MAX_NAME_LENGTH
        ? [{ column: "Par_LBN", reason: "participant_name_too_long" }]
        : []),
    ];
    if (issues.length > 0 || !acoId) {
      rejections.push({ rowNumber, acoId: safeIdToken(idRaw), issues });
      continue;
    }
    const entry = byAco.get(acoId) ?? { firstRow: rowNumber, names: new Set<string>() };
    if (entry.names.has(name)) duplicates += 1;
    else {
      entry.names.add(name);
      acceptedRows += 1;
    }
    byAco.set(acoId, entry);
  }

  const records: DatasetRecord[] = [];
  for (const [acoId, entry] of byAco) {
    if (entry.names.size > MAX_NAMES_PER_ACO) {
      rejections.push({
        rowNumber: entry.firstRow,
        acoId: safeIdToken(acoId),
        issues: [{ column: "Par_LBN", reason: "too_many_participants" }],
      });
      acceptedRows -= entry.names.size;
      continue;
    }
    const names = [...entry.names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const cells = [
      { column: "ACO_ID", cell: present(acoId) },
      { column: "participant_names", cell: present(names) },
    ];
    records.push({
      rowNumber: entry.firstRow,
      acoId,
      rowHash: await sha256Hex(JSON.stringify(cells)),
      cells,
    });
  }
  records.sort((a, b) => a.rowNumber - b.rowNumber);
  rejections.sort((a, b) => a.rowNumber - b.rowNumber);
  return {
    ok: true,
    schemaHash: table.schemaHash,
    counts: {
      rowsRead: dataRows.length,
      accepted: acceptedRows,
      rejected: new Set(rejections.map((r) => r.rowNumber)).size,
      duplicate: duplicates,
      nonRecord: nonRecords,
    },
    records,
    rejections,
  };
}
