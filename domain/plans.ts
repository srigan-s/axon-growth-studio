/**
 * Where a customer is on the three steps Mirror Physics publishes. What a step includes comes from the pricing
 * page. What to check before moving up is ours, because Mirror publishes no rules for that and no prices.
 */
export const PLANS_READ = "2026-12-30";

export const PLAN_STEPS = [
  {
    key: "explore",
    name: "Explore",
    price: "Free",
    time: "One to two weeks",
    days: 14,
    includes: ["All of Axon, with 50+ tools", "Runs on Mirror's cloud", "Public data only"],
  },
  {
    key: "evaluate",
    name: "Evaluate",
    price: "Per team, by the month",
    time: "One to three months",
    days: 90,
    includes: ["Your own data and tools", "Your own private cloud", "Onboarding and support"],
  },
  {
    key: "enterprise",
    name: "Enterprise",
    price: "Per team, by the year",
    time: "For as long as you want",
    days: null,
    includes: [
      "An Axon only your company has",
      "Can run on your own computers",
      "Hands-on support with an agreement",
    ],
  },
] as const;
export type PlanStep = (typeof PLAN_STEPS)[number]["key"];

/** When each step began. The last one with a date is where they are. */
export type PlanDates = Record<PlanStep, number | null>;
export const DAY_MS = 86_400_000;
export const PRICE_LENGTH = 60;

export const stepOf = (dates: PlanDates) => PLAN_STEPS.findLast((s) => dates[s.key] !== null);
export const nextStep = (key: PlanStep | null) =>
  PLAN_STEPS[PLAN_STEPS.findIndex((s) => s.key === key) + 1];

export interface Progress {
  step: PlanStep;
  /** The first day is day 1. */
  day: number;
  /** The most days Mirror gives for this step. Null when it has no end. */
  of: number | null;
  /** Counts today. 0 when the time is up. */
  daysLeft: number | null;
}
export function progress(dates: PlanDates, now: number): Progress | null {
  const step = stepOf(dates);
  const began = step && dates[step.key];
  if (!step || began === null || began === undefined) return null;
  const day = Math.max(1, Math.floor((now - began) / DAY_MS) + 1);
  return {
    step: step.key,
    day,
    of: step.days,
    daysLeft: step.days === null ? null : Math.max(0, step.days - day + 1),
  };
}

/** What the app already knows from the pilot. Null means nobody has said yet, which is not a no. */
export interface PilotFacts {
  passed: boolean | null;
  keep: boolean | null;
  security: boolean;
}
export interface Need {
  key: "passed" | "keep" | "security" | "price";
  text: string;
  /** Null while nobody has said. */
  met: boolean | null;
}

/** What to have before the next step. These are our suggestions, not Mirror's rules. */
export function needsFor(step: PlanStep, facts: PilotFacts, price: string | null): Need[] {
  if (step === "enterprise") return [];
  const early = step === "explore";
  const has = (yes: boolean) => yes || null;
  return [
    {
      key: "passed",
      text: early ? "Axon passed their questions" : "Axon passed on their own data",
      met: facts.passed,
    },
    { key: "keep", text: "Their people would keep using it", met: facts.keep },
    ...(early
      ? [
          {
            key: "security" as const,
            text: "Their security team signed off",
            met: has(facts.security),
          },
        ]
      : []),
    {
      key: "price",
      text: early ? "They have a monthly price" : "They have a yearly price",
      met: has(price !== null),
    },
  ];
}
export const isReady = (needs: readonly Need[]) => needs.length > 0 && needs.every((n) => n.met);
