import { DAY_MS } from "./plans";

/** What a company can answer on its page, strongest first. "no" is the way out under "Not now". */
export const PAGE_ANSWERS = ["yes", "later", "no"] as const;
export type PageAnswer = (typeof PAGE_ANSWERS)[number];

/** Several people can open one page. One yes is enough, and one no doesn't speak for the rest. */
export const theirAnswer = (answers: readonly (PageAnswer | null)[]): PageAnswer | null =>
  PAGE_ANSWERS.find((a) => answers.includes(a)) ?? null;

export const LATER = [
  [30, "In a month"],
  [90, "In three months"],
] as const;
export const NOTE_LENGTH = 200;
export const QUESTION_LENGTH = 300;
export const REPLY_LENGTH = 600;
/** Enough for a real conversation, and few enough that a leaked link can't fill the page. */
export const MAX_QUESTIONS = 60;
export const MAX_FROM_ONE = 20;
export const MAX_VISITORS = 100;
/** A random value their browser keeps. It tells two visitors apart and says nothing about who they are. */
export const isVisitor = (who: string) => /^[\w-]{8,64}$/.test(who);

/** How long a page stays open. */
export const PAGE_DAYS = 90;

/** The day to ask again, as YYYY-MM-DD. */
export const askAgainOn = (now: number, days: number) =>
  new Date(now + days * DAY_MS).toISOString().slice(0, 10);

/** Mirror Physics' own sign-up page, where the free weeks start. */
export const SIGN_UP = "https://axon.mirrorphysics.com/signup";
