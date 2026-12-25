import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  associationTypeV,
  claimTypeV,
  edgeBasisV,
  edgeKindV,
  networkProviderV,
  originV,
  professionalKindV,
  reviewStateV,
  roleCategoryV,
  runProviderV,
  runStatusV,
  sourceKindV,
  strengthV,
  suppressionKeyKindV,
  verificationV,
} from "./lib/peopleValidators";
import {
  cellsValidator,
  failureKindValidator,
  issuesValidator,
  provenanceValidator,
  roleValidator,
  snapshotStatusValidator,
} from "./lib/validators";

const dimensionSettingV = v.object({ enabled: v.boolean(), weight: v.number() });

/**
 * Convex indexes are not unique constraints. Uniqueness of (workspace, namespace, externalId),
 * (workspace, dataset, expected hash) and (workspace, operationKey) is enforced inside mutations,
 * which Convex serializes through optimistic concurrency control.
 */
export default defineSchema({
  workspaces: defineTable({ name: v.string(), createdAt: v.number() }),

  memberships: defineTable({
    workspaceId: v.id("workspaces"),
    /** Clerk token identifier (issuer|subject). Roles are read here, never from the client. */
    subject: v.string(),
    roles: v.array(roleValidator),
    active: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_workspace_subject", ["workspaceId", "subject"])
    .index("by_subject", ["subject"]),

  /** Active-snapshot pointer per dataset. Activation is a compare-and-set on this document. */
  datasetState: defineTable({
    workspaceId: v.id("workspaces"),
    datasetKey: v.string(),
    activeSnapshotId: v.union(v.id("sourceSnapshots"), v.null()),
    version: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace_dataset", ["workspaceId", "datasetKey"]),

  sourceSnapshots: defineTable({
    workspaceId: v.id("workspaces"),
    datasetKey: v.string(),
    status: snapshotStatusValidator,
    /** SHA-256 the importer was told to expect. */
    expectedSha256: v.string(),
    /** SHA-256 of the bytes actually parsed. Distinct from the original source hash for fixtures. */
    inputSha256: v.optional(v.string()),
    provenance: provenanceValidator,
    sourceUrl: v.string(),
    periodStart: v.string(),
    periodEnd: v.string(),
    parserVersion: v.string(),
    schemaHash: v.optional(v.string()),
    bytes: v.optional(v.number()),
    retrievedAt: v.optional(v.number()),
    rowsRead: v.optional(v.number()),
    accepted: v.optional(v.number()),
    rejected: v.optional(v.number()),
    duplicate: v.optional(v.number()),
    nonRecord: v.optional(v.number()),
    /** Staged documents (equals accepted for row-per-ACO datasets; one per ACO for participants). */
    records: v.optional(v.number()),
    failureKind: v.optional(failureKindValidator),
    failureCode: v.optional(v.string()),
    failureMessage: v.optional(v.string()),
    /** Active snapshot at creation time; activation requires the pointer to still equal it. */
    baseSnapshotId: v.union(v.id("sourceSnapshots"), v.null()),
    operationKey: v.string(),
    createdBy: v.string(),
    createdAt: v.number(),
    activatedAt: v.optional(v.number()),
    /** Measured Convex transaction usage of the activation mutation (see ctx.meta.getTransactionMetrics). */
    activationUsage: v.optional(
      v.object({
        documentsRead: v.number(),
        documentsWritten: v.number(),
        databaseQueries: v.number(),
        bytesRead: v.number(),
        bytesWritten: v.number(),
      }),
    ),
    workflowId: v.optional(v.string()),
  })
    .index("by_workspace_dataset", ["workspaceId", "datasetKey"])
    .index("by_workspace_expected", ["workspaceId", "datasetKey", "expectedSha256"])
    .index("by_workspace_operation", ["workspaceId", "operationKey"]),

  /** Accepted records only, with allow-listed fields and per-field value states. */
  sourceRecords: defineTable({
    workspaceId: v.id("workspaces"),
    snapshotId: v.id("sourceSnapshots"),
    rowKey: v.string(),
    rowNumber: v.number(),
    rowHash: v.string(),
    cells: cellsValidator,
  }).index("by_snapshot_key", ["snapshotId", "rowKey"]),

  importRejections: defineTable({
    workspaceId: v.id("workspaces"),
    snapshotId: v.id("sourceSnapshots"),
    rowNumber: v.number(),
    acoId: v.union(v.string(), v.null()),
    issues: issuesValidator,
  }).index("by_snapshot", ["snapshotId", "rowNumber"]),

  organizations: defineTable({
    workspaceId: v.id("workspaces"),
    namespace: v.literal("mssp"),
    externalId: v.string(),
    name: v.string(),
    nameHistory: v.array(v.object({ name: v.string(), snapshotId: v.id("sourceSnapshots") })),
    rosterStatus: v.union(v.literal("active"), v.literal("historical_only")),
    lastRosterSnapshotId: v.id("sourceSnapshots"),
    states: v.array(v.string()),
    track: v.union(v.literal("basic"), v.literal("enhanced"), v.literal("unknown")),
    basicLevel: v.union(v.string(), v.null()),
    agreementPeriodNum: v.union(v.number(), v.null()),
    aip: v.union(v.boolean(), v.null()),
    pss: v.union(v.boolean(), v.null()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace_key", ["workspaceId", "namespace", "externalId"])
    .index("by_workspace_status_name", ["workspaceId", "rosterStatus", "name"]),

  /** One row per workspace: the hard application-level cap on paid AI spend (integer micro-USD). */
  aiBudget: defineTable({
    workspaceId: v.id("workspaces"),
    limitMicros: v.number(),
    spentMicros: v.number(),
    reservedMicros: v.number(),
    realRunsStarted: v.number(),
    realRunsLimit: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  /** Append-only ledger of every reservation and settlement. Never stores prompts, keys or page content. */
  aiUsageEvents: defineTable({
    workspaceId: v.id("workspaces"),
    runId: v.optional(v.id("researchRuns")),
    kind: v.union(
      v.literal("reserve"),
      v.literal("settle"),
      v.literal("release"),
      v.literal("outreach"),
    ),
    micros: v.number(),
    usage: v.optional(
      v.object({
        inputTokens: v.number(),
        outputTokens: v.number(),
        cacheReadTokens: v.number(),
        cacheWriteTokens: v.number(),
        searches: v.number(),
        fetches: v.number(),
      }),
    ),
    note: v.optional(v.string()),
    at: v.number(),
  }).index("by_workspace_time", ["workspaceId", "at"]),

  /** A bounded AI research run for one organization. `result` is persisted only after validation. */
  researchRuns: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    externalId: v.string(),
    status: v.union(
      v.literal("running"),
      v.literal("completed"),
      v.literal("inconclusive"),
      v.literal("failed"),
    ),
    /** "live" = real provider call; "recorded" = imported from a clearly labelled recorded live run. */
    mode: v.union(v.literal("live"), v.literal("recorded")),
    model: v.string(),
    createdBy: v.string(),
    reservedMicros: v.number(),
    costMicros: v.number(),
    usage: v.optional(v.any()),
    workflowId: v.optional(v.string()),
    result: v.optional(v.any()),
    error: v.optional(v.string()),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_workspace_time", ["workspaceId", "startedAt"])
    .index("by_org_time", ["organizationId", "startedAt"]),

  /** Claim verification per finding source. Kept apart from the run so historical results are never rewritten. */
  evidenceChecks: defineTable({
    workspaceId: v.id("workspaces"),
    runId: v.id("researchRuns"),
    findingId: v.string(),
    url: v.string(),
    outcome: v.union(
      v.literal("verified"),
      v.literal("excerpt_not_found"),
      v.literal("page_not_retrieved"),
      v.literal("unsupported_format"),
      v.literal("not_checked"),
    ),
    method: v.union(v.literal("run_time"), v.literal("refetch")),
    checkedAt: v.number(),
  }).index("by_run", ["runId"]),

  /** Versioned outreach draft per organization. Content is human-editable; approvals snapshot it. */
  outreachDrafts: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    researchRunId: v.id("researchRuns"),
    version: v.number(),
    source: v.union(v.literal("model"), v.literal("human_edit")),
    content: v.object({
      subject: v.string(),
      body: v.string(),
      discoveryQuestions: v.array(v.string()),
    }),
    contentHash: v.string(),
    createdBy: v.string(),
    costMicros: v.number(),
    model: v.optional(v.string()),
    /** Evidence fingerprint and policy this version was written/reviewed against (Block G). Absent on older drafts. */
    evidenceFingerprint: v.optional(v.string()),
    policyVersion: v.optional(v.string()),
    /** Strategy revision behind policyVersion (M4.1). Absent on older drafts. */
    strategyRevision: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_org_version", ["organizationId", "version"])
    .index("by_workspace_time", ["workspaceId", "createdAt"]),

  /** Immutable approval snapshots. Never patched except to record revocation; never deleted. */
  approvals: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    draftId: v.id("outreachDrafts"),
    contentHash: v.string(),
    fingerprint: v.string(),
    briefMarkdown: v.string(),
    briefHash: v.string(),
    approvedBy: v.string(),
    approvedAt: v.number(),
    revokedAt: v.optional(v.number()),
  })
    .index("by_org_time", ["organizationId", "approvedAt"])
    .index("by_workspace_time", ["workspaceId", "approvedAt"]),

  /** Per-workspace prospect shortlist (a working list; it never affects scores). */
  shortlist: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    addedBy: v.string(),
    addedAt: v.number(),
  })
    .index("by_workspace_time", ["workspaceId", "addedAt"])
    .index("by_workspace_org", ["workspaceId", "organizationId"]),

  /**
   * Latest research state per organization (Block H5). Derived from researchRuns and maintained in the same
   * mutations that write them, so "latest completed run per organization" is one bounded indexed read
   * instead of a scan over the newest runs of the whole workspace. researchRuns stays append-only.
   */
  researchSummaries: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    externalId: v.string(),
    completedRunId: v.optional(v.id("researchRuns")),
    completedAt: v.optional(v.number()),
    attemptRunId: v.id("researchRuns"),
    attemptAt: v.number(),
    attemptStatus: v.union(
      v.literal("running"),
      v.literal("completed"),
      v.literal("inconclusive"),
      v.literal("failed"),
    ),
  })
    .index("by_workspace_external", ["workspaceId", "externalId"])
    .index("by_workspace_completed", ["workspaceId", "completedAt"]),

  /** One deterministic discovery run. Immutable once written; the selection is a snapshot (Block H3). */
  discoveryBatches: defineTable({
    workspaceId: v.id("workspaces"),
    createdBy: v.string(),
    createdAt: v.number(),
    /** Retried-click identity: the same request key returns the same batch. */
    requestKey: v.string(),
    /** Identity of the inputs that determined the result (strategy, policy, snapshots, review, research). */
    selectionKey: v.string(),
    strategyVersion: v.string(),
    strategy: v.object({
      presetId: v.string(),
      states: v.array(v.string()),
      track: v.string(),
      minScaleTier: v.number(),
      requireEarnedSavings: v.boolean(),
      requireDifferentiatedVbc: v.boolean(),
      batchSize: v.number(),
      explorationPct: v.number(),
    }),
    policyVersion: v.string(),
    /** Strategy revision behind policyVersion (M4.1). Absent on older batches. */
    strategyRevision: v.optional(v.number()),
    snapshotIds: v.array(v.id("sourceSnapshots")),
    requested: v.number(),
    resultCount: v.number(),
    allocation: v.object({ exploration: v.number(), followUp: v.number() }),
    filled: v.object({ exploration: v.number(), followUp: v.number() }),
    redistributed: v.number(),
    eligible: v.object({ exploration: v.number(), followUp: v.number() }),
    matchingStrategy: v.number(),
    notes: v.array(v.string()),
    /** Measured Convex transaction usage of the selection (see ctx.meta.getTransactionMetrics). */
    usage: v.optional(
      v.object({ documentsRead: v.number(), bytesRead: v.number(), databaseQueries: v.number() }),
    ),
  })
    .index("by_workspace_time", ["workspaceId", "createdAt"])
    .index("by_workspace_request", ["workspaceId", "requestKey"]),

  discoveryItems: defineTable({
    workspaceId: v.id("workspaces"),
    batchId: v.id("discoveryBatches"),
    organizationId: v.id("organizations"),
    externalId: v.string(),
    rank: v.number(),
    category: v.union(v.literal("exploration"), v.literal("follow_up")),
    rationale: v.array(v.string()),
    unknowns: v.array(v.string()),
    /** Values at selection time. Never rewritten by later research or policy changes. */
    snapshot: v.object({
      observedFit: v.union(v.number(), v.null()),
      coverage: v.number(),
      lowerBound: v.number(),
      upperBound: v.number(),
      nAb: v.union(v.number(), v.null()),
      scaleTier: v.union(v.number(), v.null()),
      financial: v.string(),
      earnSaveLoss: v.union(v.number(), v.null()),
      differentiators: v.array(v.string()),
      track: v.string(),
      states: v.array(v.string()),
      freshness: v.string(),
    }),
    createdAt: v.number(),
  })
    .index("by_batch_rank", ["batchId", "rank"])
    .index("by_workspace_org", ["workspaceId", "organizationId", "createdAt"]),

  /** Append-only review decisions (Block H4). Never patched or deleted. */
  /**
   * Manual account notes (M4.4): plain-text, user-entered, unverified context about one organization.
   * Independent of reviews and evidence; never read by scoring, opportunity matching, introduction
   * ranking, outreach fingerprints or any model prompt. Hard-deleted on request (audit keeps only the id).
   */
  accountNotes: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    /** Author's token identifier: decides who may edit or delete. Never shown. */
    authorSubject: v.string(),
    /** Display name taken from the author's own sign-in at write time (bounded). */
    authorName: v.string(),
    body: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace_org_updated", ["workspaceId", "organizationId", "updatedAt"]),

  accountReviews: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    decision: v.union(
      v.literal("escalated"),
      v.literal("saved"),
      v.literal("dismissed"),
      v.literal("reopened"),
    ),
    reasonCode: v.optional(v.string()),
    note: v.optional(v.string()),
    batchId: v.optional(v.id("discoveryBatches")),
    policyVersion: v.string(),
    /** Strategy revision behind policyVersion (M4.1). Absent on older reviews. */
    strategyRevision: v.optional(v.number()),
    reviewedBy: v.string(),
    at: v.number(),
  }).index("by_workspace_org_time", ["workspaceId", "organizationId", "at"]),

  /** Current review state, one row per reviewed organization, written with each decision. */
  /**
   * Immutable qualification strategy revisions (M4.1, D48). The highest revision of a workspace is the
   * active one; no revision means the implicit default (revision 0). Rows are inserted, never patched or
   * deleted, so every score's provenance stays reproducible. A reset inserts a new revision holding the
   * defaults.
   */
  qualificationStrategies: defineTable({
    workspaceId: v.id("workspaces"),
    revision: v.number(),
    kind: v.union(v.literal("saved"), v.literal("reset")),
    /** Scoring semantics and policy key in force when the revision was written (provenance). */
    semanticsVersion: v.string(),
    policyKey: v.string(),
    dimensions: v.object({
      need: dimensionSettingV,
      financial: dimensionSettingV,
      vbc: dimensionSettingV,
      readiness: dimensionSettingV,
      scale: dimensionSettingV,
      timing: dimensionSettingV,
    }),
    createdBy: v.string(),
    createdAt: v.number(),
  }).index("by_workspace_revision", ["workspaceId", "revision"]),

  accountStates: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    state: v.union(
      v.literal("new"),
      v.literal("escalated"),
      v.literal("saved"),
      v.literal("dismissed"),
    ),
    reviewId: v.id("accountReviews"),
    changedAt: v.number(),
    changedBy: v.string(),
    reasonCode: v.optional(v.string()),
  })
    .index("by_workspace_org", ["workspaceId", "organizationId"])
    .index("by_workspace_state", ["workspaceId", "state"]),

  /** Append-only application audit records. */
  auditEvents: defineTable({
    workspaceId: v.id("workspaces"),
    actor: v.string(),
    action: v.string(),
    resource: v.string(),
    details: v.optional(v.string()),
    at: v.number(),
  }).index("by_workspace_time", ["workspaceId", "at"]),

  // ---- V2 people and introductions (D33-D40). Invariants are enforced in mutations (M2.2+) using the
  // ---- pure domain modules; Convex indexes are not unique constraints. ----

  /** One canonical person per workspace. Contact details are never stored. `profileUrl` is never fetched. */
  professionals: defineTable({
    workspaceId: v.id("workspaces"),
    displayName: v.string(),
    normalizedName: v.string(),
    profileUrl: v.optional(v.string()),
    profileKey: v.optional(v.string()),
    /** Short label that tells apart same-name people the team knows are different (M3.4). Display only. */
    descriptor: v.optional(v.string()),
    kind: professionalKindV,
    origin: originV,
    /** Set when a profile key matched an existing person but the names were incompatible. */
    identityConflictOf: v.optional(v.id("professionals")),
    suppressedAt: v.optional(v.number()),
    createdBy: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace_profile", ["workspaceId", "profileKey"])
    .index("by_workspace_name", ["workspaceId", "normalizedName"])
    .index("by_workspace_kind", ["workspaceId", "kind"]),

  /** A person's role and employer in relation to one target ACO. The relationship and eligibility class
   * are DERIVED from claims (domain/people/eligibility.ts) and deliberately not stored. */
  affiliations: defineTable({
    workspaceId: v.id("workspaces"),
    professionalId: v.id("professionals"),
    targetOrganizationId: v.id("organizations"),
    employerName: v.string(),
    employerNormalized: v.string(),
    title: v.string(),
    roleCategory: roleCategoryV,
    reviewState: reviewStateV,
    reviewedBy: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    observedAt: v.number(),
    runId: v.optional(v.id("leadershipRuns")),
    origin: originV,
  })
    .index("by_workspace_target", ["workspaceId", "targetOrganizationId"])
    .index("by_professional", ["professionalId"]),

  /** Claim-level, source-linked evidence. Excerpts are length-capped with contact patterns stripped. */
  evidenceClaims: defineTable({
    workspaceId: v.id("workspaces"),
    affiliationId: v.id("affiliations"),
    claimType: claimTypeV,
    sourceKind: sourceKindV,
    url: v.string(),
    domain: v.string(),
    /** Text captured from the source page by the verifier. Empty when the claim has no machine-checked text. */
    excerpt: v.string(),
    /** A reviewer's own words about why they confirmed the source. Never mixed into `excerpt`. */
    reviewerRationale: v.optional(v.string()),
    verification: verificationV,
    checkedAt: v.number(),
    /** Reviewer confirmation (verification = reviewer_confirmed) requires both fields. */
    confirmedBy: v.optional(v.string()),
    confirmedAt: v.optional(v.number()),
    /** Provider-reported, display only; never used for eligibility or ranking. */
    providerConfidence: v.optional(v.number()),
    runId: v.optional(v.id("leadershipRuns")),
  }).index("by_affiliation", ["affiliationId"]),

  /** One provider discovery run per ACO; `requestKey` makes a retried click idempotent. */
  leadershipRuns: defineTable({
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    batchKey: v.string(),
    requestKey: v.string(),
    provider: runProviderV,
    status: runStatusV,
    providerJobId: v.optional(v.string()),
    reservedTenths: v.number(),
    creditTenths: v.number(),
    counts: v.optional(v.object({ leads: v.number(), accepted: v.number(), rejected: v.number() })),
    errorCode: v.optional(v.string()),
    workflowId: v.optional(v.string()),
    startedBy: v.string(),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_workspace_time", ["workspaceId", "startedAt"])
    .index("by_org_time", ["organizationId", "startedAt"])
    .index("by_workspace_request", ["workspaceId", "requestKey"])
    .index("by_batch", ["workspaceId", "batchKey"]),

  /** Provider credit budget in tenths of a credit. A limit of 0 means live calls are disabled. */
  providerBudgets: defineTable({
    workspaceId: v.id("workspaces"),
    provider: v.literal("sixtyfour"),
    limitTenths: v.number(),
    spentTenths: v.number(),
    reservedTenths: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace_provider", ["workspaceId", "provider"]),

  /** SHA-256 suppression keys; a matching person is never inserted and is hidden from reads. */
  suppressions: defineTable({
    workspaceId: v.id("workspaces"),
    keyKind: suppressionKeyKindV,
    keyHash: v.string(),
    reason: v.optional(v.string()),
    createdBy: v.string(),
    createdAt: v.number(),
  }).index("by_workspace_key", ["workspaceId", "keyKind", "keyHash"]),

  /** Relationship and association edges between professionals (manual, synthetic; Valley not configured). */
  networkEdges: defineTable({
    workspaceId: v.id("workspaces"),
    /** `edgeKey(kind, a, b)`: kind plus the unordered pair (D45). One active row per key. */
    edgeKey: v.string(),
    aId: v.id("professionals"),
    bId: v.id("professionals"),
    kind: edgeKindV,
    strength: v.optional(strengthV),
    associationType: v.optional(associationTypeV),
    basis: edgeBasisV,
    provider: networkProviderV,
    evidenceUrl: v.optional(v.string()),
    note: v.optional(v.string()),
    observedAt: v.number(),
    lastConfirmedAt: v.number(),
    /** Reviewer who confirmed a `strong` tie (confirmation date is lastConfirmedAt). */
    confirmedBy: v.optional(v.string()),
    endedAt: v.optional(v.number()),
    createdBy: v.string(),
    createdAt: v.number(),
  })
    .index("by_workspace_edge", ["workspaceId", "edgeKey"])
    .index("by_workspace_a", ["workspaceId", "aId"])
    .index("by_workspace_b", ["workspaceId", "bId"]),
});
