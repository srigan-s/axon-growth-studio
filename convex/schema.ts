import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  agentName,
  capabilityFields,
  dimensionResult,
  extractedClaim,
  match,
  num,
  opportunityFields,
  orgIdentity,
  outreachKind,
  rawContact,
  rawSource,
  roleValidator,
  runStatus,
  stage,
  text,
  valueInputs,
  warmthPerson,
  warmthSignal,
} from "./lib/validators";

const owned = { workspaceId: v.id("workspaces") };
const forOrg = { ...owned, organizationId: v.id("organizations") };

export default defineSchema({
  workspaces: defineTable({ name: v.string(), createdAt: v.number() }),
  memberships: defineTable({
    ...owned,
    subject: v.string(),
    roles: v.array(roleValidator),
    active: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_subject", ["subject"])
    .index("by_workspace_subject", ["workspaceId", "subject"]),
  auditEvents: defineTable({
    ...owned,
    actor: v.string(),
    action: v.string(),
    resource: v.string(),
    details: v.optional(v.string()),
    at: v.number(),
  }).index("by_workspace_at", ["workspaceId", "at"]),

  capabilities: defineTable({
    ...owned,
    ...capabilityFields,
    enabled: v.boolean(),
    updatedAt: v.number(),
  }).index("by_workspace_key", ["workspaceId", "key"]),

  organizations: defineTable({
    ...owned,
    ...orgIdentity,
    typeSource: v.union(v.literal("curated"), v.literal("registry"), v.literal("manual")),
    origin: v.union(v.literal("snapshot"), v.literal("registry"), v.literal("manual")),
    sizeBand: text,
    // Derived from evidence by lib/evidence.ts. Never edited by hand.
    focus: v.array(v.string()),
    modalities: v.array(v.string()),
    therapeuticAreas: v.array(v.string()),
    tools: v.array(v.string()),
    stages: v.array(v.string()),
    dims: v.array(v.object({ dimension: v.string(), score: num })),
    observedFit: num,
    coverage: v.number(),
    rankingScore: num,
    matchCount: v.number(),
    sourceCount: v.number(),
    // Working state
    shortlisted: v.boolean(),
    stage,
    owner: text,
    nextAction: text,
    followUpDate: text,
    researchStatus: v.union(runStatus, v.literal("none")),
    duplicateOf: v.optional(v.id("organizations")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_openalex", ["workspaceId", "openalexId"])
    .index("by_workspace_name", ["workspaceId", "name"]),

  sources: defineTable({
    ...forOrg,
    ...rawSource.fields,
    key: v.string(),
    retrievedAt: v.number(),
  }).index("by_org_key", ["organizationId", "key"]),

  claims: defineTable({
    ...forOrg,
    ...extractedClaim.fields,
    ref: v.string(),
    status: v.union(v.literal("eligible"), v.literal("rejected")),
    reason: text,
    checks: v.array(v.object({ name: v.string(), passed: v.boolean(), note: v.string() })),
  }).index("by_org", ["organizationId"]),

  assessments: defineTable({
    ...forOrg,
    version: v.number(),
    trigger: v.string(),
    pipelineVersion: v.string(),
    inputHash: v.string(),
    dimensions: v.array(dimensionResult),
    matches: v.array(match),
    observedFit: num,
    coverage: v.number(),
    rankingScore: num,
    at: v.number(),
    checkedAt: v.number(),
  }).index("by_org_version", ["organizationId", "version"]),

  strategies: defineTable({
    ...owned,
    name: v.string(),
    description: v.string(),
    template: text,
    /** Checked with the StrategyConfig schema on every write and read. */
    config: v.any(),
    version: v.number(),
    archived: v.boolean(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_workspace", ["workspaceId"]),

  /** Directory loads, registry searches and strategy batches share one run log. */
  discoveryRuns: defineTable({
    ...owned,
    kind: v.union(v.literal("snapshot"), v.literal("registry"), v.literal("batch")),
    status: runStatus,
    strategyId: v.optional(v.id("strategies")),
    strategyName: text,
    strategyVersion: num,
    config: v.any(),
    queries: v.array(v.string()),
    providers: v.array(v.string()),
    done: v.number(),
    total: v.number(),
    added: v.number(),
    updated: v.number(),
    duplicates: v.number(),
    eligible: v.number(),
    exclusions: v.array(v.object({ reason: v.string(), count: v.number() })),
    picks: v.array(
      v.object({
        organizationId: v.id("organizations"),
        reason: v.union(v.literal("exploration"), v.literal("follow_up")),
        observedFit: num,
        coverage: v.number(),
        rankingScore: num,
      }),
    ),
    apiCalls: v.number(),
    errors: v.array(v.string()),
    cancelRequested: v.boolean(),
    nextPage: num,
    actor: v.string(),
    startedAt: v.number(),
    finishedAt: num,
  })
    .index("by_workspace_started", ["workspaceId", "startedAt"])
    .index("by_strategy", ["strategyId", "startedAt"]),

  mergeCandidates: defineTable({
    ...owned,
    a: v.id("organizations"),
    b: v.id("organizations"),
    similarity: v.number(),
    reason: v.string(),
    status: v.union(v.literal("open"), v.literal("merged"), v.literal("distinct")),
    decidedBy: text,
    at: v.number(),
  })
    .index("by_workspace_status", ["workspaceId", "status"])
    .index("by_pair", ["a", "b"]),

  researchRuns: defineTable({
    ...forOrg,
    status: runStatus,
    fresh: v.boolean(),
    mode: v.union(v.literal("rules"), v.literal("model")),
    workflowId: text,
    warnings: v.array(v.string()),
    fitBefore: num,
    fitAfter: num,
    coverageBefore: v.number(),
    coverageAfter: num,
    costMicros: v.number(),
    error: text,
    actor: v.string(),
    startedAt: v.number(),
    finishedAt: num,
  })
    .index("by_org", ["organizationId", "startedAt"])
    .index("by_workspace_started", ["workspaceId", "startedAt"]),

  agentRuns: defineTable({
    ...forOrg,
    runId: v.id("researchRuns"),
    agent: agentName,
    order: v.number(),
    status: runStatus,
    steps: v.array(v.object({ at: v.number(), text: v.string() })),
    toolCalls: v.number(),
    sources: v.number(),
    claimsExtracted: v.number(),
    claimsRejected: v.number(),
    model: text,
    inputTokens: v.number(),
    outputTokens: v.number(),
    costMicros: v.number(),
    attempts: v.number(),
    result: text,
    error: text,
    startedAt: num,
    finishedAt: num,
    // Hand-over data for later agents in the same run.
    contacts: v.array(rawContact),
    claims: v.array(extractedClaim),
  })
    .index("by_run", ["runId", "order"])
    .index("by_workspace", ["workspaceId"]),

  opportunities: defineTable({
    ...forOrg,
    ...opportunityFields,
    review: v.union(v.literal("hypothesis"), v.literal("accepted"), v.literal("dismissed")),
    /** Absent until a person replaces the example numbers. */
    value: v.optional(valueInputs),
    updatedAt: v.number(),
  })
    .index("by_org", ["organizationId"])
    .index("by_workspace", ["workspaceId"]),

  contacts: defineTable({
    ...forOrg,
    ...rawContact.fields,
    priority: v.number(),
    reason: v.string(),
    mentions: v.number(),
  }).index("by_org", ["organizationId"]),

  proposals: defineTable({
    ...forOrg,
    version: v.number(),
    title: v.string(),
    sections: v.array(v.object({ key: v.string(), title: v.string(), body: v.string() })),
    claimRefs: v.array(v.string()),
    origin: v.union(v.literal("generated"), v.literal("edited")),
    createdBy: v.string(),
    at: v.number(),
  })
    .index("by_org_version", ["organizationId", "version"])
    .index("by_workspace", ["workspaceId"]),

  outreachDrafts: defineTable({
    ...forOrg,
    kind: outreachKind,
    recipient: text,
    subject: v.string(),
    body: v.string(),
    claimRefs: v.array(v.string()),
    capabilityKey: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("pending_review"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("exported"),
    ),
    origin: v.union(v.literal("rules"), v.literal("model"), v.literal("edited")),
    contentHash: v.string(),
    reviewNote: text,
    createdBy: v.string(),
    updatedAt: v.number(),
  })
    .index("by_org", ["organizationId"])
    .index("by_workspace", ["workspaceId"]),

  /** Append-only. Each row keeps the exact text that was decided on. */
  approvals: defineTable({
    ...forOrg,
    draftId: v.id("outreachDrafts"),
    decision: v.union(v.literal("approved"), v.literal("rejected")),
    contentHash: v.string(),
    subject: v.string(),
    body: v.string(),
    note: text,
    actor: v.string(),
    at: v.number(),
  })
    .index("by_draft", ["draftId"])
    .index("by_workspace", ["workspaceId"]),

  pipelineEvents: defineTable({
    ...forOrg,
    from: stage,
    to: stage,
    actor: v.string(),
    note: text,
    at: v.number(),
  }).index("by_org", ["organizationId", "at"]),

  notes: defineTable({
    ...forOrg,
    body: v.string(),
    actor: v.string(),
    at: v.number(),
  }).index("by_org", ["organizationId", "at"]),

  /** One row per organization: its latest warmth check. Separate from claims, contacts and scoring. */
  warmth: defineTable({
    ...forOrg,
    status: v.union(v.literal("running"), v.literal("done"), v.literal("failed")),
    /** Made-up answers from the stand-in used when no Sixtyfour key is set. */
    sample: v.boolean(),
    jobId: text,
    score: num,
    signals: v.array(warmthSignal),
    people: v.array(warmthPerson),
    error: text,
    startedAt: v.number(),
    finishedAt: num,
  })
    .index("by_org", ["organizationId"])
    .index("by_workspace", ["workspaceId"]),

  aiBudget: defineTable({
    ...owned,
    limitMicros: v.number(),
    spentMicros: v.number(),
    reservedMicros: v.number(),
    realRunsStarted: v.number(),
    realRunsLimit: v.number(),
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),
  aiUsageEvents: defineTable({
    ...owned,
    agentRunId: v.optional(v.id("agentRuns")),
    model: v.string(),
    status: v.union(v.literal("reserved"), v.literal("settled"), v.literal("failed")),
    reservedMicros: v.number(),
    costMicros: v.number(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    at: v.number(),
  }).index("by_workspace", ["workspaceId"]),
});
