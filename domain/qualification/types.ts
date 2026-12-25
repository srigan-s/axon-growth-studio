import type { ResearchEvidence } from "../research/types";
import type { Cell } from "../values";

export type DatasetId = "mssp_roster" | "mssp_py2024_results" | "mssp_participants" | "ai_research";
export type Tier = 0 | 50 | 100;
export type DimensionStatus = "strong" | "moderate" | "not_met";
export type DimensionKey = "need" | "financial" | "vbc" | "readiness" | "scale" | "timing";

/** A citation: which dataset, which period, which column, and the value as displayed. */
export type EvidenceRef = {
  /** Stable unique identity of this piece of evidence (research: run + finding). */
  id?: string;
  /** Source URL, for research evidence (rendered as a link). */
  url?: string;
  dataset: DatasetId;
  period: string;
  column: string;
  display: string;
};

export type RosterFacts = {
  status: "active" | "historical_only";
  track: "basic" | "enhanced" | "unknown";
  aip: boolean | null;
  pss: boolean | null;
  advPay: boolean | null;
  aim: boolean | null;
  pcFlex: boolean | null;
};

export type QualificationInput = {
  externalId: string;
  roster: RosterFacts;
  /** PY2024 cells by source column, or null when the organization has no PY2024 record. */
  py2024: ReadonlyMap<string, Cell> | null;
  /** Participant legal-name records (NOT sites), or null when no participants record exists. */
  participantCount: number | null;
  /** Verified facts from a completed research run, when one exists. */
  research?: ResearchEvidence | null;
  /**
   * Evaluation date (YYYY-MM-DD, UTC). Time-bound evidence (administrative hiring, 12-month recency)
   * is aged against THIS date, not the research completion date. Required: there is no default, so a
   * consumer must say which date it evaluates at, and a past evaluation is reproducible from it.
   */
  asOf: string;
};

export type DimensionResult = {
  key: DimensionKey;
  label: string;
  /** Effective weight: the configured weight when enabled, 0 when disabled. */
  weight: number;
  /** The configured weight, kept while the dimension is disabled so it can be re-enabled. */
  configuredWeight: number;
  /** false = turned off in the workspace strategy: not scored and not part of coverage. */
  enabled: boolean;
  /** null = unknown, or disabled (never Not met). */
  status: DimensionStatus | null;
  /** Score of the status (100, 50, 0); null = unknown or disabled (never zero). */
  tier: Tier | null;
  rationale: string;
  unknownReason: string | null;
  evidence: EvidenceRef[];
  notes: string[];
};

export type DispositionKey = "research_required" | "review" | "priority" | "historical_only";

export type Disposition = { key: DispositionKey; label: string; reason: string };

export type WhyItem = {
  kind: "strength" | "context" | "caution" | "unknown";
  text: string;
  evidence: EvidenceRef[];
};

export type Hypothesis = {
  id: string;
  title: string;
  discoveryQuestion: string;
  basis: EvidenceRef[];
};

export type Indicators = {
  financial: {
    /** Verified historical capacity signal from CMS results, distinct from any procurement budget. */
    capacity: "earned_payments" | "no_positive_result" | "unavailable" | "no_py2024_record";
    earnSaveLoss: number | null;
    procurementBudget: "unknown";
  };
  vbc: {
    baselineMssp: boolean;
    differentiators: { label: string; evidence: EvidenceRef[] }[];
  };
  funding: {
    rosterAip: boolean | null;
    py2024Aip: boolean | null;
    pss: boolean | null;
    /** Roster 2026 and PY2024 AIP indicators differ; preserved separately, not resolved. */
    aipIndicatorsDiffer: boolean;
  };
  scale: { nAb: number | null; period: "PY2024" | null };
};

export type Qualification = {
  /** Semantic policy key of the strategy used (see config.ts policyKeyOf). Legacy rows hold the MVP label. */
  policyVersion: string;
  /** Strategy revision that produced this score; 0 is the implicit default. */
  strategyRevision: number;
  /** false for historical_only: excluded from default ranking (policy amendment 8). */
  rankable: boolean;
  dimensions: DimensionResult[];
  /** Sum of weights of known dimensions (0-100). */
  coverage: number;
  /** Integer numerator: sum(weight x tier). All comparisons use it, never a rounded value. */
  numerator: number;
  /** Rounded display of numerator / coverage; null below the MVP display threshold. */
  observedFit: number | null;
  /** numerator / 100 (conservative: unknown counts as zero). */
  lowerBound: number;
  /** lowerBound + (100 - coverage). */
  upperBound: number;
  disposition: Disposition;
  why: WhyItem[];
  hypotheses: Hypothesis[];
  indicators: Indicators;
};
