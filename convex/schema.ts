import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  agentName,
  answerFields,
  capabilityFields,
  demoAgent,
  demoPapers,
  demoSearch,
  demoStep,
  dimensionResult,
  extractedClaim,
  match,
  num,
  openJob,
  opportunityFields,
  orgIdentity,
  outreachKind,
  pageAnswer,
  planStep,
  question,
  rawContact,
  rawSource,
  readyItem,
  roleValidator,
  runStatus,
  stage,
  teamMap,
  text,
  valueInputs,
  warmthPerson,
  warmthSignal,
  written,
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
    /** Who they are in plain words, written by a model from public records. */
    about: v.optional(written),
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
    /** What the score means, in plain words. It is written after the score and never changes it. */
    note: v.optional(written),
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
    /** The model's answer, unchecked, and the evidence it was given. */
    ai: v.optional(v.object({ about: v.string(), text })),
  })
    .index("by_run", ["runId", "order"])
    .index("by_workspace", ["workspaceId"]),

  opportunities: defineTable({
    ...forOrg,
    ...opportunityFields,
    review: v.union(v.literal("hypothesis"), v.literal("accepted"), v.literal("dismissed")),
    /** Absent until a person replaces the example numbers. */
    value: v.optional(valueInputs),
    /** The first of `validate`, when a model wrote them from this evidence. */
    written: v.optional(
      v.object({ about: v.string(), model: v.string(), questions: v.array(v.string()) }),
    ),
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
    /** Only the app starts a message to a second team, once the first one's answers are in. */
    kind: v.union(outreachKind, v.literal("next_team")),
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
    /** The rules' version of a message that a model rewrote. */
    basis: v.optional(text),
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

  /**
   * One row per organization: what its public job board last said. Never feeds a score.
   * A failed try keeps the last good answer and only sets `error` and `triedAt`.
   */
  jobBoards: defineTable({
    ...forOrg,
    status: v.union(v.literal("read"), v.literal("unread"), v.literal("failed")),
    why: text,
    url: text,
    open: num,
    partial: v.boolean(),
    /** `foundAt` is set when a later check was the first to see a post, so it is new. */
    jobs: v.array(openJob.extend({ foundAt: num })),
    error: text,
    readAt: num,
    triedAt: v.number(),
  })
    .index("by_org", ["organizationId"])
    .index("by_workspace", ["workspaceId"]),

  /** `todo` holds the boards still to read, so a stopped or restarted run knows what is left. */
  jobRuns: defineTable({
    ...owned,
    status: v.union(v.literal("running"), v.literal("done"), v.literal("stopped")),
    workflowId: text,
    todo: v.array(v.object({ orgs: v.array(v.id("organizations")), lane: v.number() })),
    total: v.number(),
    failed: v.number(),
    actor: v.string(),
    startedAt: v.number(),
    finishedAt: num,
  }).index("by_workspace", ["workspaceId"]),

  /** `found` keeps the last good answer while its papers are read again, or if that fails. */
  teamMaps: defineTable({
    ...forOrg,
    running: v.boolean(),
    startedAt: v.number(),
    readAt: num,
    error: text,
    found: v.union(teamMap, v.null()),
  }).index("by_org", ["organizationId"]),

  /**
   * Papers read to find a public Axon demo that fits. `found` is what they say, for a match on words, and
   * `agent` is what an AI agent picked. Both keep the last good answer.
   */
  demoChecks: defineTable({
    ...forOrg,
    running: v.boolean(),
    startedAt: v.number(),
    readAt: num,
    error: text,
    found: v.union(demoPapers, v.null()),
    agent: v.optional(demoAgent),
  }).index("by_org", ["organizationId"]),
  /** What the agent has done so far. Kept apart while it works, because each step is a write. */
  demoTrails: defineTable({ ...forOrg, ...demoSearch, steps: v.array(demoStep) }).index("by_org", [
    "organizationId",
  ]),

  /** What a pilot can't begin without. A row means it is in place, and says who or what. */
  readiness: defineTable({
    ...forOrg,
    item: readyItem,
    detail: v.string(),
    actor: v.string(),
    at: v.number(),
  }).index("by_org", ["organizationId", "item"]),

  /** The newest row is the pilot on screen. Starting again adds a row, so earlier results stay. */
  scorecards: defineTable({
    ...forOrg,
    questions: v.array(question),
    /** Null until somebody picks one. It is locked with the questions by the first try. */
    target: num,
    tries: v.number(),
    agreedAt: num,
    changedAt: v.number(),
    actor: v.string(),
  }).index("by_org", ["organizationId"]),

  /** A page the customer opens without an account. Whoever has the token can open it, so it can be closed. */
  feedbackLinks: defineTable({
    ...forOrg,
    token: v.string(),
    open: v.boolean(),
    closesAt: v.number(),
    actor: v.string(),
    at: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_org", ["organizationId"]),

  /** One answer per browser and try, so sending again changes an answer instead of adding one. */
  feedback: defineTable({
    ...forOrg,
    linkId: v.id("feedbackLinks"),
    scorecardId: v.id("scorecards"),
    tries: v.number(),
    /** A random value their browser keeps. We don't know who it is. */
    who: v.string(),
    ...answerFields,
    at: v.number(),
  })
    .index("by_org", ["organizationId"])
    .index("by_link", ["linkId"]),

  /** The page a company opens from its message: its video, its demo, three buttons and the helper. */
  companyPages: defineTable({
    ...forOrg,
    token: v.string(),
    /** The match its video is about. */
    capabilityKey: v.string(),
    open: v.boolean(),
    closesAt: v.number(),
    actor: v.string(),
    at: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_org", ["organizationId"]),

  /** One browser that opened a page, and what it answered. */
  pageVisits: defineTable({
    ...forOrg,
    pageId: v.id("companyPages"),
    /** A random value their browser keeps. We don't know who it is. */
    who: v.string(),
    firstAt: v.number(),
    lastAt: v.number(),
    answer: v.union(pageAnswer, v.null()),
    /** The day they said to ask again, as YYYY-MM-DD. */
    again: text,
    note: text,
    answeredAt: num,
    sharedAt: num,
  })
    .index("by_page", ["pageId", "who"])
    .index("by_org", ["organizationId"]),

  /** What was asked on a page and what the helper said, kept as it was said. */
  pageQuestions: defineTable({
    ...forOrg,
    pageId: v.id("companyPages"),
    who: v.string(),
    text: v.string(),
    keys: v.array(v.string()),
    said: v.array(
      v.object({
        text: v.string(),
        from: v.union(v.object({ label: v.string(), url: v.string() }), v.null()),
      }),
    ),
    next: v.array(v.string()),
    /** "waiting" means a person has to answer. */
    status: v.union(v.literal("answered"), v.literal("waiting")),
    reply: text,
    repliedAt: num,
    at: v.number(),
  })
    .index("by_page", ["pageId", "who"])
    .index("by_org", ["organizationId"])
    .index("by_workspace_status", ["workspaceId", "status"]),

  /** When a customer began each step on Mirror's pricing page, and the price we were quoted for it. */
  planSteps: defineTable({
    ...forOrg,
    step: planStep,
    /** Null while only its price is known. */
    startedAt: num,
    price: text,
    actor: v.string(),
    /** When the start was recorded, which can be later than the day it began. */
    at: v.number(),
  })
    .index("by_org", ["organizationId", "step"])
    .index("by_workspace", ["workspaceId"]),

  /** Field notes: one thing one customer asked for. */
  asks: defineTable({
    ...forOrg,
    ask: v.string(),
    actor: v.string(),
    at: v.number(),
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
