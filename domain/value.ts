/**
 * What a matched capability could be worth to one team. Public sources never say how often a team runs a
 * workflow or how long it takes, so this is arithmetic on stated assumptions, not evidence. It never
 * changes a match or fit score, and it is never put in an outreach draft. The demo video shows it, labelled.
 */
export interface ValueInputs {
  runsPerMonth: number;
  hoursPerRun: number;
  /** Percent of hands-on time that Axon might remove, as a cautious and a hopeful guess. */
  shareLow: number;
  shareHigh: number;
  hourlyRate: number;
}

const SHARED = { shareLow: 20, shareHigh: 40, hourlyRate: 100 };
/** [what one run means, runs a month, hands-on hours a run]. Placeholders to be replaced by a real team's answers. */
const EXAMPLES: Record<string, [string, number, number]> = {
  docking: ["preparing, docking and reviewing one set of molecules", 8, 3],
  virtual_screening: ["setting up and triaging one screen", 2, 12],
  conformers: ["generating and checking one conformer set", 8, 1],
  molecular_dynamics: ["preparing, running and analyzing one simulation", 4, 8],
  admet: ["predicting and reviewing properties for one batch", 8, 2],
  structure_prediction: ["predicting and checking one structure", 4, 3],
  structure_review: ["reviewing one structure before modeling", 4, 3],
  generative_design: ["one round of generating and filtering ideas", 2, 10],
  quantum_chemistry: ["setting up and checking one calculation", 4, 4],
  retrosynthesis: ["checking routes for one batch of molecules", 4, 3],
  literature: ["answering one research question from papers", 8, 3],
  orchestration: ["running one multi-step workflow by hand", 8, 4],
};
const FALLBACK: [string, number, number] = ["one complete pass through the workflow", 4, 4];

export const runMeaning = (key: string) => (EXAMPLES[key] ?? FALLBACK)[0];
export function exampleInputs(key: string): ValueInputs {
  const [, runsPerMonth, hoursPerRun] = EXAMPLES[key] ?? FALLBACK;
  return { runsPerMonth, hoursPerRun, ...SHARED };
}

const LIMITS: Record<keyof ValueInputs, [string, number]> = {
  runsPerMonth: ["Runs a month", 10_000],
  hoursPerRun: ["Hands-on hours a run", 1000],
  shareLow: ["Low share", 100],
  shareHigh: ["High share", 100],
  hourlyRate: ["Cost of an hour", 10_000],
};
/** The first problem in plain words, or null. */
export function valueProblem(v: ValueInputs): string | null {
  for (const [k, [name, max]] of Object.entries(LIMITS) as [keyof ValueInputs, [string, number]][])
    if (!Number.isFinite(v[k]) || v[k] < 0 || v[k] > max)
      return `${name} must be between 0 and ${max.toLocaleString("en-US")}.`;
  return v.shareLow > v.shareHigh ? "The low share can't be above the high share." : null;
}

export interface ValueEstimate {
  hoursToday: number;
  hoursLow: number;
  hoursHigh: number;
  dollarsLow: number;
  dollarsHigh: number;
}
const round1 = (x: number) => Math.round(x * 10) / 10;
export function estimateValue(v: ValueInputs): ValueEstimate {
  const today = v.runsPerMonth * v.hoursPerRun;
  const low = (today * v.shareLow) / 100;
  const high = (today * v.shareHigh) / 100;
  return {
    hoursToday: round1(today),
    hoursLow: round1(low),
    hoursHigh: round1(high),
    dollarsLow: Math.round(low * v.hourlyRate),
    dollarsHigh: Math.round(high * v.hourlyRate),
  };
}

const span = (a: string, b: string) => (a === b ? a : `${a} to ${b}`);
const num = (n: number) => n.toLocaleString("en-US");
export const hoursText = (e: ValueEstimate) => span(num(e.hoursLow), num(e.hoursHigh));
export const dollarsText = (e: ValueEstimate) =>
  span(`$${num(e.dollarsLow)}`, `$${num(e.dollarsHigh)}`);
