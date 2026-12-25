import type { DatasetKey } from "../domain/datasets";
import {
  PARTICIPANTS_DATASET_KEY,
  PARTICIPANTS_PARSER_VERSION,
} from "../domain/participants/parse";
import { PY2024_DATASET_KEY, PY2024_PARSER_VERSION } from "../domain/performance/py2024";
import { ROSTER_DATASET_KEY, ROSTER_PARSER_VERSION } from "../domain/roster/columns";

/**
 * Server-side source registry. Clients never supply URLs (API_CONTRACTS ingestion.start).
 * `pinnedSha256` is the SHA-256 of the ORIGINAL CMS bytes observed on 2026-12-09.
 */
export const ROSTER_SOURCE = {
  datasetKey: ROSTER_DATASET_KEY,
  parserVersion: ROSTER_PARSER_VERSION,
  url: "https://data.cms.gov/sites/default/files/2026-04/358ddf60-c203-41ef-a0c6-a62a79f466ee/PY2026_Medicare_Shared_Savings_Program_Organizations.csv",
  allowedHosts: ["data.cms.gov"] as readonly string[],
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  pinnedSha256: "e8639a0f4f4bcfa5ea2744b04b9336efe806229ba0c0c7cd2fcc121fdff9b7c4",
  maxBytes: 5_000_000,
  timeoutMs: 30_000,
  maxRedirects: 3,
} as const;

/** PY2024 Financial and Quality Results (corrected 2026-07-17). Original bytes pinned 2026-12-09. */
export const PY2024_SOURCE = {
  datasetKey: PY2024_DATASET_KEY,
  parserVersion: PY2024_PARSER_VERSION,
  url: "https://data.cms.gov/sites/default/files/2026-07/fb6ba14b-3450-47c2-8ff5-d1f2a5bdb3e3/PY_Financial_and_Quality_Results_2024_revised%202026_07_17.csv",
  allowedHosts: ["data.cms.gov"] as readonly string[],
  periodStart: "2024-01-01",
  periodEnd: "2024-12-31",
  pinnedSha256: "b32873e80634f122bc6ce8ef9614c0a87f44852e27ebb6b0217284c4a8a19c62",
  maxBytes: 2_000_000,
  timeoutMs: 45_000,
  maxRedirects: 3,
} as const;

/** 2026 ACO participants (legal business names). Only ACO_ID and Par_LBN are ever read. */
export const PARTICIPANTS_SOURCE = {
  datasetKey: PARTICIPANTS_DATASET_KEY,
  parserVersion: PARTICIPANTS_PARSER_VERSION,
  url: "https://data.cms.gov/sites/default/files/2026-01/453bc69c-61a4-4030-8d03-e33895fd1cfd/PY2026_Medicare_Shared_Savings_Program_Participants.csv",
  allowedHosts: ["data.cms.gov"] as readonly string[],
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  pinnedSha256: "64890239d5b369b45a842d9175c508c70be7e023c6a9ed6a2e5b17b93dd17314",
  maxBytes: 8_000_000,
  timeoutMs: 60_000,
  maxRedirects: 3,
} as const;

export type SourceConfig = {
  datasetKey: string;
  parserVersion: string;
  url: string;
  allowedHosts: readonly string[];
  periodStart: string;
  periodEnd: string;
  pinnedSha256: string;
  maxBytes: number;
  timeoutMs: number;
  maxRedirects: number;
};

export const SOURCES: Record<DatasetKey, SourceConfig> = {
  [ROSTER_SOURCE.datasetKey]: ROSTER_SOURCE,
  [PY2024_SOURCE.datasetKey]: PY2024_SOURCE,
  [PARTICIPANTS_SOURCE.datasetKey]: PARTICIPANTS_SOURCE,
};
