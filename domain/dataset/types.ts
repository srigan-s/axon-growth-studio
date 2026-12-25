import type { ImportCounts, RosterFailureCode, RosterRejection } from "../roster/parse";
import type { Cell } from "../values";

export type DatasetCell = { column: string; cell: Cell };

/** One stageable record, keyed by canonical ACO ID. */
export type DatasetRecord = {
  rowNumber: number;
  acoId: string;
  rowHash: string;
  cells: DatasetCell[];
};

/**
 * Result of parsing any dataset. `counts` is row accounting (accepted + rejected + duplicate +
 * nonRecord = rowsRead). `records` are the staged documents: for row-per-ACO files these equal
 * `counts.accepted`; for the participants file they are one record per ACO.
 */
export type DatasetParseResult =
  | {
      ok: true;
      schemaHash: string;
      counts: ImportCounts;
      records: DatasetRecord[];
      rejections: RosterRejection[];
    }
  | {
      ok: false;
      failure: { code: RosterFailureCode; message: string; columns?: string[] };
    };
