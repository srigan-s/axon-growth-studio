/** Structured research output. Everything the model says is untrusted until validated (see validate.ts). */
export const FINDING_KINDS = ["fact", "inference", "hypothesis"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

export const FINDING_TOPICS = ["need", "readiness", "timing", "financial", "context"] as const;
export type FindingTopic = (typeof FINDING_TOPICS)[number];

export const SIGNAL_TYPES = [
  "leadership_change",
  "new_initiative",
  "funding_or_investment",
  "quality_performance_pressure",
  "risk_or_contract_change",
  "technology_initiative",
  "workforce_or_capacity",
  "administrative_hiring",
  "expansion_or_merger",
  "other",
] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

/**
 * What a finding's source actually documents, as labelled by the model. The application only ever uses
 * this label to DEMOTE (see classifyFact): it can never make a finding qualify.
 * documented_need: the source itself states an operational burden, reporting pressure or organizational need.
 * reported_measure: the source reports a measure, score or performance gap without stating a burden.
 * other: anything else. unspecified: the model gave no valid label (set by validation, treated as not documented).
 * Findings stored before this field existed carry no label at all and keep their original treatment.
 */
export const EVIDENCE_NATURES = ["documented_need", "reported_measure", "other"] as const;
export type EvidenceNature = (typeof EVIDENCE_NATURES)[number] | "unspecified";

export type ResearchSource = {
  url: string;
  title: string;
  /** Set by the application at validation time, never by the model. */
  retrievedAt: string;
  /** Short excerpt or paraphrase of what the source states; not machine-verified against the page. */
  excerpt: string;
};

export type Finding = {
  id: string;
  /** Optional model-supplied label; the application re-derives attribution and never promotes it. */
  attribution?: "direct" | "participant" | "parent_affiliate" | "context" | "unresolved";
  kind: FindingKind;
  topic: FindingTopic;
  /** Buying signal category when the finding is a dated, sourced event. */
  signal: SignalType | null;
  /** Optional model label, validated and demote-only. Absent on findings stored before it existed. */
  evidenceNature?: EvidenceNature;
  statement: string;
  /** YYYY, YYYY-MM or YYYY-MM-DD of the underlying event or publication, when known. */
  evidenceDate: string | null;
  confidence: "high" | "medium" | "low";
  sources: ResearchSource[];
};

export type Opportunity = {
  id: string;
  title: string;
  /** supported_inference: grounded in cited findings. hypothesis: a discovery idea, not evidence. */
  basis: "supported_inference" | "hypothesis";
  rationale: string;
  findingIds: string[];
  discoveryQuestion: string;
};

export type Unknown = { topic: FindingTopic; note: string };

export type ResearchResult = {
  summary: string;
  findings: Finding[];
  opportunities: Opportunity[];
  unknowns: Unknown[];
  rejected: { count: number; reasons: string[] };
};

/** What the scoring engine consumes: eligible facts only (see evidence.ts). */
export type ResearchEvidence = {
  runId: string;
  completedAt: string;
  /** Hash of the eligible fact identities; part of the approval fingerprint. */
  eligibleKey: string;
  facts: {
    id: string;
    topic: FindingTopic;
    signal: SignalType | null;
    /** Carried from the finding; absent for facts from runs stored before the label existed. */
    evidenceNature?: EvidenceNature;
    /** How the fact relates to the ACO, derived by the application (never model-promoted). */
    attribution: "direct" | "participant";
    statement: string;
    evidenceDate: string | null;
    domain: string;
    /** Independence group: two facts in the same group never corroborate each other. */
    group: string;
    url: string;
  }[];
};
