/**
 * Running a pilot: what has to be in place first, and whether it worked. A scientist at the customer writes
 * questions they already know the answers to, both sides agree how many have to be right, and only then does
 * Axon see them. People type everything in here, and none of it changes a fit score.
 */

/** What a pilot can't begin without. */
export const READY = [
  { key: "data", title: "Data", need: "Which data will they use?" },
  { key: "access", title: "Access", need: "Who can log in to Axon?" },
  { key: "security", title: "Security sign-off", need: "Who signed off, and on what?" },
  { key: "scientist", title: "Scientist to judge", need: "Who decides if an answer is right?" },
] as const;
export type ReadyKey = (typeof READY)[number]["key"];

/** Too few questions prove little, and too many take a scientist all day. */
export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 10;
const MAX_LENGTH = 200;
/** After this many, asking the same questions again only shows that somebody learned them. */
export const MAX_TRIES = 3;

export const MISSES = [
  ["data", "Missing data"],
  ["tool", "Wrong tool"],
  ["unclear", "Hard to follow"],
] as const;
export type Miss = (typeof MISSES)[number][0];

export interface Question {
  ask: string;
  /** One mark for each try it was asked in. A question that was right is not asked again. */
  marks: { right: boolean; why: Miss | null }[];
}
export interface Scorecard {
  questions: Question[];
  /** Null until somebody picks one. Then it is locked with the questions. */
  target: number | null;
  /** 0 while both sides are still agreeing. */
  tries: number;
}

export const lowestTarget = (questions: number) => Math.ceil(questions / 2);
/** Four in five, unless both sides agree on something else. */
export const usualTarget = (questions: number) => Math.ceil(questions * 0.8);

/** The first problem in plain words, or null. Without a target it is a draft, which may still be short. */
export function questionsProblem(asks: readonly string[], target: number | null): string | null {
  if (asks.length > MAX_QUESTIONS) return `${MAX_QUESTIONS} questions is the most.`;
  if (asks.some((a) => a.length > MAX_LENGTH))
    return `Keep each question under ${MAX_LENGTH} characters.`;
  if (new Set(asks.map((a) => a.toLowerCase())).size < asks.length)
    return "Two of the questions are the same.";
  if (target === null) return null;
  if (asks.length < MIN_QUESTIONS) return `Write at least ${MIN_QUESTIONS} questions.`;
  const lowest = lowestTarget(asks.length);
  return Number.isInteger(target) && target >= lowest && target <= asks.length
    ? null
    : `The target must be between ${lowest} and ${asks.length}.`;
}

const isRight = (q: Question) => q.marks.at(-1)?.right === true;
const isOpen = (q: Question, tries: number) => !isRight(q) && q.marks.length < tries;
/** Asked in the current try, so its mark can still be set or corrected. */
export const isAsked = (q: Question, tries: number) =>
  tries > 0 && (q.marks.length === tries || isOpen(q, tries));

export interface Result {
  step: "agree" | "first" | "fix" | "show";
  target: number;
  /** Questions without a mark in this try. They count as not asked yet, never as wrong. */
  open: number[];
  right: number;
  firstRight: number;
  /** Every question asked in this try has a mark. Until then there is no result. */
  done: boolean;
  passed: boolean;
  misses: number[];
  canRetry: boolean;
}

export function readScorecard({ questions, target, tries }: Scorecard): Result {
  const where = (keep: (q: Question) => boolean) =>
    questions.flatMap((q, i) => (keep(q) ? [i] : []));
  const need = target ?? usualTarget(questions.length);
  const open = where((q) => isOpen(q, tries));
  const right = where(isRight).length;
  const done = tries > 0 && open.length === 0;
  const passed = done && right >= need;
  return {
    step: tries === 0 ? "agree" : passed ? "show" : tries === 1 && !done ? "first" : "fix",
    target: need,
    open,
    right,
    firstRight: where((q) => q.marks[0]?.right === true).length,
    done,
    passed,
    misses: done ? where((q) => !isRight(q)) : [],
    canRetry: done && !passed && tries < MAX_TRIES,
  };
}

/** The misses grouped by what has to be fixed. Ones without a reason come last. */
export function toFix(questions: readonly Question[], misses: readonly number[]) {
  const reasons: (readonly [Miss | null, string])[] = [...MISSES, [null, "No reason yet"]];
  return reasons.flatMap(([why, name]) => {
    const at = misses.filter((i) => (questions[i]?.marks.at(-1)?.why ?? null) === why);
    return at.length ? [{ name, at }] : [];
  });
}

export const verdict = (right: number, target: number) =>
  right === target
    ? "Right on the target."
    : right > target
      ? `${right - target} above the target.`
      : `${target - right} short of the target.`;

const TRY = ["first try", "second try", "third try"] as const;
export const tryName = (n: number) => TRY[n - 1] ?? `try ${n}`;

/** What happened to one question, for its line on the result page. */
export function outcome({ marks }: Question): string {
  const last = marks.at(-1);
  if (!last) return "Not asked yet";
  if (last.right)
    return marks.length === 1 ? "Right the first time" : `Right on the ${tryName(marks.length)}`;
  const why = MISSES.find(([k]) => k === last.why)?.[1].toLowerCase();
  return why ? `Wrong: ${why}` : "Wrong";
}

/** How the score came about, for the result page. */
export function howItWent({ firstRight, right, target }: Result, questions: number): string[] {
  const fixed = right - firstRight;
  return [
    `The target was ${target} of ${questions}, agreed before the first try.`,
    ...(fixed ? [`${firstRight} right the first time, then ${fixed} more after fixes.`] : []),
  ];
}
