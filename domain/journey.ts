import type { Stage } from "./stages";

/**
 * Where one customer is, in the order the work happens. The video goes out before the pilot, because it is
 * what gets the yes. Their other teams come last, once the first one tried Axon and wants to keep it.
 * Every step is read from what was recorded, never guessed.
 */
export const JOURNEY = [
  { key: "find", name: "Find", tab: "fit" },
  { key: "research", name: "Research", tab: "evidence" },
  { key: "plan", name: "Plan", tab: "match" },
  { key: "video", name: "Send the video", tab: "outreach#film" },
  { key: "yes", name: "They say yes", tab: "outreach#film" },
  { key: "pilot", name: "Pilot", tab: "pilot" },
  { key: "feedback", name: "Their feedback", tab: "pilot#feedback" },
  { key: "teams", name: "Other teams", tab: "pilot#teams" },
] as const;
export type JourneyKey = (typeof JOURNEY)[number]["key"];

export interface JourneyFacts {
  stage: Stage;
  researched: boolean;
  /** Research found a place for Axon in their work. */
  planned: boolean;
  /** Something about the pilot is written down. Nobody does that before a yes, so it counts as one. */
  begun: boolean;
  passed: boolean;
  liked: boolean;
}
/** `skipped` was never recorded, though a later step was. `no` is a customer who turned us down. */
export type StepState = "done" | "skipped" | "now" | "next" | "no";

const SENT: readonly Stage[] = [
  "contacted",
  "discovery_meeting",
  "pilot_discussion",
  "won",
  "lost",
];
const YES: readonly Stage[] = ["pilot_discussion", "won"];

export const saidYes = (stage: Stage, begun: boolean) => begun || YES.includes(stage);

export function readJourney(f: JourneyFacts) {
  const yes = saidYes(f.stage, f.begun);
  const facts = [
    true,
    f.researched,
    f.researched && f.planned,
    yes || SENT.includes(f.stage),
    yes,
    f.passed,
    f.passed && f.liked,
  ];
  const last = facts.lastIndexOf(true);
  const closed = f.stage === "lost" || f.stage === "archived";
  const steps = JOURNEY.map((step, i) => {
    let state: StepState = "next";
    if (facts[i]) state = "done";
    else if (i < last) state = "skipped";
    else if (step.key === "yes" && f.stage === "lost") state = "no";
    else if (i === last + 1 && !closed) state = "now";
    return { ...step, state };
  });
  return { steps, now: steps.find((s) => s.state === "now")?.key ?? null };
}

/** Why there is nothing to send, in the same words on every tab. */
export const nothingToSend = (org: { disposition: string; researchStatus: string }) =>
  org.disposition === "out_of_scope"
    ? "This organization is marked out of scope, so there is nothing to send."
    : org.researchStatus === "completed"
      ? "Research found no work here that Axon covers, so there is nothing to send yet."
      : "Run research first. Everything here is written from what it finds.";
