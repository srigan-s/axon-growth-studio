/**
 * Results Mirror Physics has published about Axon. They are the vendor's own tests, so every use of a
 * figure shows its post, its date and what limits it.
 */
export interface PublishedResult {
  title: string;
  url: string;
  date: string;
  /** Word for word. */
  quote: string;
  caveat: string;
}

const post = (slug: string) => `https://mirrorphysics.substack.com/p/${slug}`;

export const PUBLISHED = {
  parallel_md: {
    title: "Scalable Molecular Dynamics with Agentic AI",
    url: post("scalable-molecular-dynamics"),
    date: "2026-03-05",
    quote:
      "a total of 120 different configurations—all run in parallel through a few simple prompts",
    caveat: "Very short simulations of well-studied proteins",
  },
  screening: {
    title: "Virtual Screening with Axon",
    url: post("virtual-screening-with-axon"),
    date: "2026-02-19",
    quote:
      "Axon enabled us to strategize around, set up, and run a subset of DUD-E end-to-end in hours",
    caveat: "Axon needed some oversight along the way",
  },
  property_models: {
    title: "Molecular Property Prediction with Axon",
    url: post("molecular-property-prediction-with"),
    date: "2026-02-27",
    quote:
      "this process took less than an hour and required relatively little input from us to produce usable models",
    caveat: "Public data, and the model settings weren't tuned",
  },
  design_run: {
    title: "Boltz API: A new and powerful tool for drug discovery",
    url: post("boltz-api-a-new-and-powerful-tool"),
    date: "2026-06-17",
    quote:
      "Boltz API’s small molecule design workflow took under an hour for 5,000 generated molecules",
    caveat: "Boltz made the molecules. Axon planned and launched the run",
  },
  conformer_search: {
    title: "Supercharging Rowan’s tools with AI agents",
    url: post("supercharging-rowans-tools-with-ai"),
    date: "2026-03-12",
    quote: "Axon set up, ran, and analyzed the calculations",
    caveat: "One example molecule, atorvastatin. No time was published",
  },
  tool_calls: {
    title: "Lessons in (Agentic) Chemistry",
    url: post("lessons-in-agentic-chemistry"),
    date: "2026-11-13",
    quote: "averaging around 12 tool calls per human turn",
    caveat: "People still reviewed the work, and the AI's own costs were high",
  },
  agent_benchmark: {
    title: "Equipping Agentic AI for Scientific Research",
    url: post("equipping-ai-for-scientific-research"),
    date: "2026-01-30",
    quote:
      "accounting for these completions, Axon was 3⨉ faster and 30% cheaper on average to completed tasks",
    caveat:
      "Compared with another AI agent, not with work by hand. Tasks were cut off at 10 minutes",
  },
  pay_for_use: {
    title: "Bringing High-Performance Computing to Drug Discovery Agents with Modal",
    url: post("bringing-high-performance-computing"),
    date: "2026-09-01",
    quote:
      "Only pay for the compute that’s used; containers launch instantly when needed and the check closes when tools complete.",
    caveat: "No prices are published",
  },
} as const satisfies Record<string, PublishedResult>;

export type PublishedKey = keyof typeof PUBLISHED;

/** What Mirror Physics' pricing page says about starting. No dollar price is published. */
export const PRICING = {
  url: "https://www.mirrorphysics.com/pricing",
  quote: "Getting started is free for up to two weeks.",
} as const;
