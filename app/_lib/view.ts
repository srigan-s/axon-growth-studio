import type { DirectoryFacets } from "../../domain/directory";
import type { QualFilter, QualSummary } from "../../domain/qualification/assemble";
import type { Qualification } from "../../domain/qualification/types";
import type { Restriction } from "../../domain/research/availability";
import type { Cell } from "../../domain/values";

/** Data-source-neutral view models: the Convex-backed pages and the fixture preview both produce these. */
export type DirectoryRow = {
  /** Route key: Convex document id (live) or ACO ID (preview). */
  key: string;
  externalId: string;
  name: string;
  rosterStatus: "active" | "historical_only";
  states: string[];
  track: "basic" | "enhanced" | "unknown";
  basicLevel: string | null;
  agreementPeriodNum: number | null;
  aip: boolean | null;
  pss: boolean | null;
  q: QualSummary;
  /** null = not researched. eligible = facts that count toward the score (policy v2). */
  research?: { eligible: number; facts: number } | null;
  shortlisted?: boolean;
};

export type DirectoryPageView = {
  items: DirectoryRow[];
  total: number;
  facets: DirectoryFacets;
  truncated: boolean;
};

export type DirectoryQuery = {
  search: string;
  state: string;
  track: "" | "basic" | "enhanced";
  status: "active" | "historical_only";
  offset: number;
  sort: NonNullable<QualFilter["sort"]>;
  evidence: "" | "py2024";
  financial: "" | "earned";
  vbc: "" | "differentiated";
  minScale: 0 | 50 | 75 | 100;
};

export const PAGE_SIZE = 25;

export type SourceView = {
  status: string;
  sourceUrl: string;
  periodStart: string;
  periodEnd: string;
  retrievedAt: number | null;
  parserVersion: string;
  rowNumber: number | null;
  rowHash: string | null;
  inputSha256: string | null;
  expectedSha256: string;
  provenanceKind: "original" | "sanitized_fixture";
  originalSha256: string | null;
};

export type DetailView = {
  organization: DirectoryRow & { nameHistory: { name: string }[] };
  source: SourceView;
  observations: { column: string; cell: Cell }[];
  qualification: Qualification;
  participants: { count: number | null; names: string[]; truncated: boolean };
  citations: CitationView[];
};

export type CitationView = {
  dataset: string;
  label: string;
  period: string;
  inputSha256: string | null;
  provenanceKind: "original" | "sanitized_fixture" | null;
  parserVersion: string | null;
  rowHash: string | null;
  present: boolean;
};

export type DatasetSnapshotView = {
  status: "staging" | "validated" | "active" | "superseded" | "failed";
  activatedAt: number | null;
  provenanceKind: "original" | "sanitized_fixture";
  originalSha256: string | null;
  inputSha256: string | null;
  expectedSha256: string;
  rowsRead: number | null;
  accepted: number | null;
  rejected: number | null;
  duplicate: number | null;
  nonRecord: number | null;
  records?: number | null;
  bytes?: number | null;
  retrievedAt?: number | null;
  parserVersion?: string;
  schemaHash?: string | null;
};

export type SnapshotView = DatasetSnapshotView & {
  key: string;
  createdAt: number;
  failureKind: string | null | undefined;
  failureCode: string | null;
  failureMessage: string | null;
};

export type EnrichmentSourceView = {
  datasetKey: "mssp_py2024_results" | "mssp_participants";
  period: string;
  sourceUrl: string;
  pinnedSha256: string;
  activeSnapshot: DatasetSnapshotView | null;
  latestSnapshot: SnapshotView | null;
};

export type SourcesPageView = {
  sourceUrl: string;
  pinnedSha256: string;
  activeOrganizations: number;
  historicalOnlyOrganizations: number;
  activeSnapshot: SnapshotView | null;
  snapshots: SnapshotView[];
};

/** Research and outreach view models, shared by the live pages and the recorded-fixture preview. */
import type { ApprovalState, OutreachContent } from "../../domain/outreach/types";
import type { FindingAssessment } from "../../domain/research/evidence";
import type { ResearchResult } from "../../domain/research/types";

export type ResearchRunView = {
  id: string;
  status: "running" | "completed" | "inconclusive" | "failed";
  /** "live": real provider call made in this workspace. "recorded": a recorded live run replayed in the preview. */
  mode: "live" | "recorded";
  model: string;
  completedAt: number | null;
  costMicros: number;
  error: string | null;
  usage: {
    searches?: number;
    fetches?: number;
    inputTokens?: number;
    outputTokens?: number;
  } | null;
  result: ResearchResult | null;
  /** Per-finding attribution, verification and eligibility (see domain/research/evidence.ts). */
  assessments: Record<string, FindingAssessment> | null;
};

export type BudgetView = {
  limitMicros: number;
  spentMicros: number;
  remainingMicros: number;
  reservePerRunMicros: number;
  realRunsStarted: number;
  realRunsLimit: number;
  canStart: boolean;
  blockedReason: string | null;
  restrictions: Restriction[];
};

export type OutreachData = {
  hasResearch: boolean;
  /** False when no eligible evidence exists (server rule). Absent in the read-only preview. */
  canGenerate?: boolean;
  draft: {
    id: string;
    version: number;
    source: "model" | "human_edit";
    content: OutreachContent;
    model: string | null;
    costMicros: number;
    /** Whether it was written/reviewed against the current evidence. Absent in the read-only preview. */
    basis?: "current" | "outdated" | "unrecorded";
  } | null;
  approval: ApprovalState;
  /** Newest first. Absent in the read-only preview, which only has one recorded version. */
  history?: {
    version: number;
    source: "model" | "human_edit";
    createdAt: number;
    basis?: "current" | "outdated" | "unrecorded";
  }[];
  briefMarkdown: string;
  /** "recorded" = shown from a recorded live draft in the read-only preview. */
  mode: "live" | "recorded";
};

/** Agent activity and workspace overview view models (live: Convex queries; preview: recorded fixtures). */
export type ActivityRun = {
  id: string;
  organizationId: string | null;
  externalId: string;
  name: string;
  status: "running" | "completed" | "inconclusive" | "failed";
  mode: "live" | "recorded";
  model: string;
  /** null = not recorded (for example recorded fixtures), which is different from zero. */
  startedAt: number | null;
  completedAt: number | null;
  costMicros: number;
  reservedMicros: number | null;
  usage: Record<string, number> | null;
  findings: number | null;
  rejected: { count: number; reasons: string[] } | null;
  checks: Record<string, number> | null;
  error: string | null;
};
export type ActivityDraft = {
  id: string;
  organizationId: string | null;
  externalId: string;
  name: string;
  version: number;
  source: "model" | "human_edit";
  createdAt: number;
  costMicros: number;
  model: string | null;
};
export type ActivityApproval = {
  id: string;
  organizationId: string | null;
  externalId: string;
  name: string;
  approvedAt: number;
  revokedAt: number | null;
};
export type ActivityView = {
  runs: ActivityRun[];
  drafts: ActivityDraft[];
  approvals: ActivityApproval[];
};
export type OutreachHubRow = {
  id: string;
  organizationId: string | null;
  externalId: string;
  name: string;
  version: number;
  source: "model" | "human_edit";
  createdAt: number;
  approval: "approved" | "stale" | "none" | "unchecked";
};
export type OutreachHubData = { drafts: OutreachHubRow[]; checked: number; truncated: boolean };
export type OrgRef = { organizationId: string | null; externalId: string; name: string };
export type OverviewActivity = {
  id: string;
  kind: "research" | "draft" | "approval";
  title: string;
  organization: string | null;
  at: number;
};
export type OverviewData = {
  activeOrganizations: number;
  researched: number;
  shortlisted: number;
  drafts: number;
  approved: number;
  pending: (OrgRef & { state: string })[];
  /** Approved and pending describe only the newest `checked` organizations with drafts. */
  outreachCoverage: { checked: number; truncated: boolean };
  recent: (OrgRef & {
    completedAt: number;
    coverage: number;
    observedFit: number | null;
    disposition: string;
    facts: number;
    eligible: number;
  })[];
  nextActions: string[];
  shortlistPreview: OrgRef[];
  opportunities: OpportunityRollup[];
  budget: {
    limitMicros: number;
    spentMicros: number;
    reservedMicros: number;
    realRunsStarted: number;
    realRunsLimit: number;
  } | null;
};
export type ShortlistRow = OrgRef & {
  states: string[];
  addedAt: number;
  coverage: number;
  observedFit: number | null;
  disposition: string;
  researched: boolean;
};

/** Per-capability evidence counts across researched accounts (see matchOpportunities). */
export type OpportunityRollup = {
  capability: string;
  /** Researched accounts with any match for this capability. */
  orgs: number;
  /** Matches backed by an eligible, verified research fact. */
  supported: number;
  /** Matches triggered by CMS public data only. */
  indicative: number;
  /** Matches from findings that did not qualify as eligible evidence. */
  contextOnly: number;
};
