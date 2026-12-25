import type { DatasetParseResult } from "./dataset/types";
import { PARTICIPANTS_DATASET_KEY, parseParticipantsCsv } from "./participants/parse";
import { PY2024_DATASET_KEY, parsePy2024Csv } from "./performance/py2024";
import { ROSTER_DATASET_KEY } from "./roster/columns";
import { countsOf, parseRosterCsv } from "./roster/parse";

export const DATASET_KEYS = [
  ROSTER_DATASET_KEY,
  PY2024_DATASET_KEY,
  PARTICIPANTS_DATASET_KEY,
] as const;
export type DatasetKey = (typeof DATASET_KEYS)[number];
export const isDatasetKey = (value: string): value is DatasetKey =>
  (DATASET_KEYS as readonly string[]).includes(value);

/** Single entry point used by the import action: every dataset yields the same normalized result. */
export async function parseDatasetCsv(
  key: DatasetKey,
  bytes: Uint8Array,
): Promise<DatasetParseResult> {
  switch (key) {
    case ROSTER_DATASET_KEY: {
      const parsed = await parseRosterCsv(bytes);
      if (!parsed.ok) return parsed;
      return {
        ok: true,
        schemaHash: parsed.schemaHash,
        counts: countsOf(parsed),
        records: parsed.accepted,
        rejections: parsed.rejections,
      };
    }
    case PY2024_DATASET_KEY:
      return parsePy2024Csv(bytes);
    case PARTICIPANTS_DATASET_KEY:
      return parseParticipantsCsv(bytes);
  }
}
