import type { Restriction } from "../research/availability";
import type { Freshness } from "./freshness";
import type { ReviewState } from "./review";
import type { Category, SelectionSnapshot } from "./select";
import type { Strategy } from "./strategy";

/** What the Discovery page shows. Shared by the live backend and the read-only fixture preview. */
export type BatchView = {
  id: string;
  createdAt: number;
  strategy: Strategy;
  strategyVersion: string;
  policyVersion: string;
  requested: number;
  resultCount: number;
  allocation: { exploration: number; followUp: number };
  filled: { exploration: number; followUp: number };
  redistributed: number;
  eligible: { exploration: number; followUp: number };
  matchingStrategy: number;
  notes: string[];
  /** Period labels of the CMS datasets that were active (no database ids). */
  sources: string[];
};

export type DiscoveryRowView = {
  /** Convex document id live, ACO ID in the preview. Used for routing and actions only. */
  key: string;
  externalId: string;
  name: string;
  states: string[];
  track: "basic" | "enhanced" | "unknown";
  review: { state: ReviewState; changedAt: number | null; reasonCode: string | null };
  /** Values recorded when the account was selected. Null for accounts added outside a batch. */
  item: null | {
    batchId: string;
    batchAt: number;
    rank: number;
    category: Category;
    rationale: string[];
    unknowns: string[];
    snapshot: SelectionSnapshot;
  };
  /** Current qualification and research state, distinct from the snapshot above. */
  current: {
    observedFit: number | null;
    coverage: number;
    research: { eligible: number; facts: number } | null;
    freshness: Freshness;
    nAb: number | null;
    earnedSharedSavings: number | null;
  };
};

export type InboxView = {
  counts: Record<ReviewState, number>;
  rows: DiscoveryRowView[];
  latestBatch: BatchView | null;
  batches: BatchView[];
  /** True when more rows exist than the inbox returns. */
  truncated: boolean;
};

export type ResearchGate = {
  canStart: boolean;
  /** Plain-language reason when research cannot start. */
  reason: string | null;
  /** Every active restriction, each with its own cause. */
  restrictions: Restriction[];
  remainingMicros: number;
  reservePerRunMicros: number;
  realRunsStarted: number;
  realRunsLimit: number;
};
