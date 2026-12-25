import { type Infer, v } from "convex/values";

export const roleValidator = v.union(
  v.literal("admin"),
  v.literal("analyst"),
  v.literal("reviewer"),
);

const nullable = <T extends ReturnType<typeof v.string> | ReturnType<typeof v.number>>(x: T) =>
  v.union(x, v.null());
export const text = nullable(v.string());
export const num = nullable(v.number());

export const provider = v.union(
  v.literal("openalex"),
  v.literal("europepmc"),
  v.literal("nih_reporter"),
  v.literal("clinicaltrials"),
  v.literal("website"),
);

export const rawSource = v.object({
  externalId: v.string(),
  provider,
  sourceType: v.union(
    v.literal("publication"),
    v.literal("grant"),
    v.literal("trial"),
    v.literal("website"),
  ),
  title: v.string(),
  content: v.string(),
  url: v.string(),
  publishedAt: text,
  attribution: v.union(
    v.literal("lead"),
    v.literal("contributing"),
    v.literal("owner"),
    v.literal("sponsor"),
  ),
  awardUsd: v.optional(num),
  startsOn: v.optional(text),
  active: v.optional(v.boolean()),
  phase: v.optional(text),
  contentHash: v.optional(v.string()),
  /** True when only the quoted sentences were stored, not the full text. */
  excerpted: v.optional(v.boolean()),
});

export const rawContact = v.object({
  name: v.string(),
  role: v.string(),
  basis: v.union(v.literal("authorship"), v.literal("grant_pi"), v.literal("official_page")),
  sourceUrl: v.string(),
  sourceTitle: v.string(),
  seenOn: text,
});

const level = v.union(v.literal("high"), v.literal("medium"), v.literal("low"));

export const extractedClaim = v.object({
  sourceId: v.string(),
  claimType: v.string(),
  claimKey: v.string(),
  statement: v.string(),
  excerpt: v.string(),
  classification: v.union(v.literal("fact"), v.literal("inference"), v.literal("hypothesis")),
  confidence: level,
  polarity: v.union(v.literal("supports"), v.literal("contradicts")),
  extractor: v.string(),
});

const evidenceRef = v.object({
  claimId: v.optional(v.string()),
  sourceId: v.optional(v.string()),
  url: v.string(),
  label: v.string(),
});

export const dimensionResult = v.object({
  dimension: v.string(),
  score: num,
  confidence: v.union(level, v.null()),
  rationale: v.string(),
  missing: v.array(v.string()),
  supporting: v.array(evidenceRef),
  contradicting: v.array(evidenceRef),
});

export const match = v.object({
  capabilityKey: v.string(),
  score: v.number(),
  components: v.object({
    taxonomy: v.number(),
    toolOverlap: v.number(),
    textSimilarity: v.number(),
    documentation: v.number(),
  }),
  claimIds: v.array(v.string()),
  workflowKeys: v.array(v.string()),
  toolKeys: v.array(v.string()),
});

export const opportunityFields = {
  capabilityKey: v.string(),
  title: v.string(),
  score: v.number(),
  confidence: level,
  documentation: v.string(),
  observed: v.array(
    v.object({
      statement: v.string(),
      excerpt: v.string(),
      ref: v.string(),
      sourceKey: v.string(),
    }),
  ),
  problem: v.string(),
  plausibility: v.string(),
  integration: v.string(),
  unknowns: v.array(v.string()),
  validate: v.array(v.string()),
};

/** A team's own numbers for the value estimate (domain/value.ts). */
export const valueInputs = v.object({
  runsPerMonth: v.number(),
  hoursPerRun: v.number(),
  shareLow: v.number(),
  shareHigh: v.number(),
  hourlyRate: v.number(),
});

export const capabilityFields = {
  key: v.string(),
  name: v.string(),
  description: v.string(),
  scientificDomain: v.string(),
  workflowKeys: v.array(v.string()),
  integrations: v.array(v.string()),
  inputs: v.array(v.string()),
  outputs: v.array(v.string()),
  compute: v.string(),
  limitations: v.array(v.string()),
  verificationStatus: v.union(
    v.literal("documented"),
    v.literal("inferred"),
    v.literal("not_documented"),
  ),
  documentationUrl: v.string(),
  pilot: v.object({
    task: v.string(),
    hypothesis: v.string(),
    questions: v.array(v.string()),
    success: v.array(v.string()),
  }),
};

export const outreachKind = v.union(
  v.literal("introduction"),
  v.literal("technical_partnership"),
  v.literal("research_collaboration"),
  v.literal("pilot_invitation"),
  v.literal("follow_up"),
  v.literal("discovery_meeting"),
);

export const warmthSignal = v.object({
  key: v.union(
    v.literal("hiring"),
    v.literal("funding"),
    v.literal("leadership"),
    v.literal("investment"),
    v.literal("people"),
  ),
  status: v.union(
    v.literal("found"),
    v.literal("not_found"),
    v.literal("unverified"),
    v.literal("unknown"),
  ),
  detail: text,
  date: text,
  confidence: num,
  sources: v.array(v.string()),
});
export const warmthPerson = v.object({
  name: v.string(),
  title: v.string(),
  profile: text,
  location: text,
});

export const stage = v.union(
  v.literal("discovered"),
  v.literal("shortlisted"),
  v.literal("research_pending"),
  v.literal("research_completed"),
  v.literal("qualified"),
  v.literal("pilot_proposed"),
  v.literal("outreach_drafted"),
  v.literal("outreach_approved"),
  v.literal("contacted"),
  v.literal("discovery_meeting"),
  v.literal("pilot_discussion"),
  v.literal("won"),
  v.literal("lost"),
  v.literal("archived"),
);

export const agentName = v.union(
  v.literal("organization"),
  v.literal("scientific"),
  v.literal("commercial"),
  v.literal("verification"),
  v.literal("fit"),
  v.literal("architect"),
  v.literal("outreach"),
);
export type AgentName = Infer<typeof agentName>;

export const runStatus = v.union(
  v.literal("pending"),
  v.literal("running"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("cancelled"),
  v.literal("awaiting_review"),
);

export const orgIdentity = {
  name: v.string(),
  aliases: v.array(v.string()),
  orgType: v.string(),
  disposition: v.string(),
  dispositionReason: text,
  website: text,
  domain: text,
  openalexId: text,
  rorId: text,
  city: text,
  country: text,
  worksCount: num,
  topicWorks: num,
};
