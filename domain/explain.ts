import { MATCH_WEIGHTS } from "./matching";
import type { Dimension } from "./scoring";
import { MIN_CONFIDENCE, RECENT_MONTHS, WARM_AT, WARMTH_SIGNALS } from "./warmth";

/** The one place the app's plain-language definitions live, so every screen says the same thing. */

export const METRICS = {
  fit: {
    name: "Fit",
    unit: "0 to 100",
    short: "how well the evidence we have matches Axon",
    how: "The weighted average of the six fit scores below, using only the ones with evidence.",
    not: "Not a chance of buying. A high fit from little evidence is only a lead.",
  },
  coverage: {
    name: "Coverage",
    unit: "0 to 100%",
    short: "how much of the fit score has evidence behind it",
    how: "The weights of the scores we could work out, divided by all the weights.",
    not: "Not quality. Low coverage means we know little, not that the organization is a poor fit.",
  },
  ranking: {
    name: "Ranking score",
    unit: "0 to 100",
    short: "the order organizations are listed in",
    how: "Fit × (0.4 + 0.6 × coverage), then reduced for existing Mirror Physics associations (× 0.5), possible competitors (× 0.4) and out-of-scope organizations (× 0.1).",
    not: "Not a separate judgment. Fit 80 at 50% coverage ranks at 56, below fit 65 at 100% coverage, which ranks at 65.",
  },
  match: {
    name: "Match",
    unit: "0 to 100",
    short: "how strongly their published work lines up with one Axon capability",
    how: `Points for workflow evidence (up to ${MATCH_WEIGHTS.taxonomy}), shared tools (${MATCH_WEIGHTS.toolOverlap}), similar wording (${MATCH_WEIGHTS.textSimilarity}) and how clearly Mirror Physics documents the capability (${MATCH_WEIGHTS.documentation}).`,
    not: "Not proof of need. It is a reason to ask.",
  },
  value: {
    name: "Estimated value",
    unit: "hours and dollars a month",
    short: "staff time one team might get back each month",
    how: "Runs a month × hands-on hours a run × the share of that time Axon might remove. Dollars are those hours × the cost of an hour.",
    not: "Not evidence or a promise. It starts from example numbers until you enter the team's own, and it never changes match or fit.",
  },
  warmth: {
    name: "Warmth",
    unit: "0 to 100",
    short: "how much reason there is to talk now",
    how: `Points for ${Object.values(WARMTH_SIGNALS)
      .map((s) => `${s.name.charAt(0).toLowerCase()}${s.name.slice(1)} (${s.points})`)
      .join(
        ", ",
      )}. News must be from the last ${RECENT_MONTHS} months. News and job openings need a source and at least ${MIN_CONFIDENCE}% confidence. ${WARM_AT} or more is warm.`,
    not: "Not a sign they know Mirror Physics or want to buy, and it never changes fit or ranking. Unknown if none of the timing signals could be checked.",
  },
  jobs: {
    name: "Computational jobs",
    unit: "a count",
    short: "computational chemistry jobs open on their own careers site",
    how: "We read each organization's public job board and go by the job title. Software is counted only when the post names it.",
    not: "Not proof of need, and it never changes fit or ranking. Many boards can't be read automatically. Those show as unknown, not as zero.",
  },
  confidence: {
    name: "Confidence",
    unit: "low, medium or high",
    short: "how many separate sources back a score",
    how: "For a fit score: 1 source is low, 2 or 3 is medium, 4 or more is high. Bottlenecks are always low. For a capability match: 1 is low, 2 is medium, 3 or more is high.",
    not: "Not a check that the sources are right.",
  },
} as const;
export type MetricKey = keyof typeof METRICS;

export const MATCH_PARTS = [
  [
    "taxonomy",
    "Workflow evidence",
    "Verified quotes that describe this work. More quotes earn more points.",
  ],
  ["toolOverlap", "Shared tools", "Tools they name that Axon also lists. Two earn full points."],
  [
    "textSimilarity",
    "Similar wording",
    "How close their wording is to the capability's description.",
  ],
  [
    "documentation",
    "Documented by Mirror Physics",
    "Full points if stated publicly, half if only inferred.",
  ],
] as const;

export interface Rubric {
  question: string;
  points: string[];
  /** Highest score this rubric can give. */
  max: number;
  why?: string;
  unknown: string;
}
export const RUBRICS: Record<Dimension, Rubric> = {
  scientific_alignment: {
    question: "Do they do the kind of science Axon supports?",
    points: [
      "Up to 45 for sources describing computational workflows",
      "Up to 25 for sources about small molecules and related types",
      "Up to 30 for recent papers on computational drug discovery",
    ],
    max: 100,
    why: "The first few sources earn the most.",
    unknown: "no source describes relevant research",
  },
  workflow_compatibility: {
    question: "Do they run workflows that Axon has a capability for?",
    points: [
      "Up to 25 for each of their four best-evidenced workflows",
      "Minus 12 for each sign that they sell discovery software, up to 36",
    ],
    max: 100,
    why: "Lower-confidence quotes count for 0.6 of a quote.",
    unknown: "no source describes a matching workflow",
  },
  research_bottlenecks: {
    question: "Do they write about limits Axon might ease?",
    points: ["25 to start", "15 for each source describing a limit in cost, time or accuracy"],
    max: 70,
    why: "Papers describe a field's limits, not this team's own.",
    unknown: "no source describes a limit",
  },
  funding_capacity: {
    question: "Do they have the resources to run a project?",
    points: [
      "Active NIH awards: 20, or 30 from $500,000, 40 from $2 million, 50 from $10 million",
      "Active trials: 25, or 35 from five, 45 from twenty",
      "35 if a source mentions financing",
    ],
    max: 85,
    why: "Money for research isn't a software budget.",
    unknown: "no award, trial or financing is found",
  },
  integration_readiness: {
    question: "Do they already use tools that work with Axon?",
    points: [
      "20 to start",
      "18 for each tool that Axon also lists",
      "8 for each other computational tool",
    ],
    max: 90,
    why: "Tools in a paper may not be the ones in daily use.",
    unknown: "no source names a tool",
  },
  commercial_timing: {
    question: "Is there a reason to talk now?",
    points: [
      "40 for computational hiring",
      "30 for a grant begun in the past 18 months",
      "35 for financing in the past 18 months",
    ],
    max: 85,
    why: "None of these shows that they intend to buy.",
    unknown: "none of these signals is found",
  },
};

export const AGENTS = [
  {
    key: "organization",
    job: "Confirms who they are",
    reads: "The OpenAlex registry and their official website",
    produces: "A confirmed name, location and website text",
    ai: "says who they are in plain words, and reads their website for work the word search missed",
  },
  {
    key: "scientific",
    job: "Finds the science they publish",
    reads: "OpenAlex and Europe PMC papers",
    produces: "Papers that show their workflows, tools and molecule types",
    ai: "reads up to 12 of their papers for work the word search missed",
  },
  {
    key: "commercial",
    job: "Finds funding and activity",
    reads: "NIH RePORTER grants and ClinicalTrials.gov",
    produces: "Active grants, trials and named investigators",
    ai: "reads their grants and trials for work the word search missed",
  },
  {
    key: "verification",
    job: "Checks every claim",
    reads: "Everything the first three stored",
    produces: "Claims kept or rejected with a reason, and ranked contacts",
    ai: "takes a second look at every claim the AI proposed",
  },
  {
    key: "fit",
    job: "Scores the organization",
    reads: "Only claims that passed the checks",
    produces: "The six fit scores, fit and coverage",
    ai: "puts the score into plain words. The score itself is fixed math",
  },
  {
    key: "architect",
    job: "Works out where Axon could help",
    reads: "Checked claims and Axon's public capabilities",
    produces: "Capability matches and a pilot proposal",
    ai: "writes up to three questions about their own published work",
  },
  {
    key: "outreach",
    job: "Drafts the first message",
    reads: "The strongest match and its sources",
    produces:
      "A draft for a person to approve, if this is a prospect with fit of 25 or more. It never sends",
    ai: "writes the message around their own work. A person must approve it",
  },
] as const;
