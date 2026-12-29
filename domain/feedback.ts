import { ASK_LENGTH } from "./asks";

/**
 * What the people who tried the pilot said. They mark the answers and fill this in themselves, on a page that
 * needs no account, so none of it passes through whoever is selling to them.
 */
export const USE = [
  ["yes", "Yes"],
  ["not_yet", "Not yet"],
  ["no", "No"],
] as const;
export type Use = (typeof USE)[number][0];

export interface Answer {
  use: Use;
  helped: string | null;
  /** The one thing to change. Short enough to become a field note as it is. */
  change: string | null;
  /** Whether their other teams may be told the result and what they said. */
  share: boolean;
}

export const HELPED_LENGTH = 200;
export const CHANGE_LENGTH = ASK_LENGTH;
/** A private page stays open this long, unless somebody turns it off sooner. */
export const OPEN_DAYS = 30;
/** Enough for everyone on a pilot, and few enough that a leaked link can't fill the page. */
export const MAX_ANSWERS = 20;

/** Trims the text, and gives the first problem in plain words or null. */
export function readAnswer(a: Answer): { answer: Answer; problem: string | null } {
  const text = (s: string | null) => s?.trim() || null;
  const answer = { ...a, helped: text(a.helped), change: text(a.change) };
  const long = (s: string | null, most: number) => (s?.length ?? 0) > most;
  const problem = long(answer.helped, HELPED_LENGTH)
    ? `Keep what helped under ${HELPED_LENGTH} characters.`
    : long(answer.change, CHANGE_LENGTH)
      ? `Keep what to change under ${CHANGE_LENGTH} characters.`
      : null;
  return { answer, problem };
}

export interface Verdict {
  yes: number;
  total: number;
  /** More of them would keep using it than not. An even split is not a yes. */
  liked: boolean;
  /** One person saying no is enough, because the result belongs to everyone who took part. */
  mayShare: boolean;
}
export function readFeedback(answers: readonly Answer[]): Verdict {
  const total = answers.length;
  const yes = answers.filter((a) => a.use === "yes").length;
  return {
    yes,
    total,
    liked: yes > total - yes,
    mayShare: total > 0 && answers.every((a) => a.share),
  };
}

/** Only what was said about this try counts, so a fix gets a fresh answer. */
export const aboutThisTry = <T extends { scorecardId: string; tries: number }>(
  rows: readonly T[],
  card: { _id: string; tries: number } | undefined,
) => rows.filter((r) => r.scorecardId === card?._id && r.tries === card.tries);
