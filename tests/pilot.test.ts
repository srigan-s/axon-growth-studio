import { describe, expect, it } from "vitest";
import { type Answer, aboutThisTry, readFeedback } from "../domain/feedback";
import { type JourneyFacts, nothingToSend, readJourney } from "../domain/journey";
import {
  howItWent,
  isAsked,
  type Question,
  questionsProblem,
  readScorecard,
  toFix,
} from "../domain/pilot";

const right = { right: true, why: null };
const wrong = (why: "data" | "tool" | "unclear" | null = null) => ({ right: false, why });
/** One question for each list of marks. */
const asked = (...marks: Question["marks"][]): Question[] =>
  marks.map((m, i) => ({ ask: `Question ${i + 1}?`, marks: m }));
const asks = (n: number) => Array.from({ length: n }, (_, i) => `Question ${i + 1}?`);

describe("agreeing on the questions", () => {
  it("lets a draft be short, but not a pilot that starts", () => {
    expect(questionsProblem(asks(2), null)).toBeNull();
    expect(questionsProblem(asks(4), 4)).toContain("at least 5");
    expect(questionsProblem(asks(5), 4)).toBeNull();
    expect(questionsProblem(asks(11), null)).toContain("10 questions is the most");
  });

  it("keeps the target between half of the questions and all of them", () => {
    expect(questionsProblem(asks(9), 4)).toContain("between 5 and 9");
    expect(questionsProblem(asks(9), 10)).toContain("between 5 and 9");
    expect(questionsProblem(asks(9), 5.5)).toContain("between 5 and 9");
    expect(questionsProblem(asks(9), 5)).toBeNull();
  });

  it("refuses the same question twice", () => {
    expect(questionsProblem(["Which won?", "which won?"], null)).toContain("the same");
  });
});

describe("reading a scorecard", () => {
  it("never counts a question without a mark as wrong", () => {
    const r = readScorecard({
      questions: asked([right], [wrong("data")], [], [], []),
      target: 4,
      tries: 1,
    });
    expect(r).toMatchObject({ step: "first", right: 1, open: [2, 3, 4], done: false });
    expect(r.misses).toEqual([]);
    expect(r.passed).toBe(false);
  });

  it("asks only the missed questions again, and keeps what the first try scored", () => {
    const questions = asked([right], [right], [right], [wrong("data"), right], [wrong("tool")]);
    const r = readScorecard({ questions, target: 4, tries: 2 });
    expect(r).toMatchObject({ step: "fix", right: 4, firstRight: 3, open: [4], done: false });
    expect(questions.map((q) => isAsked(q, 2))).toEqual([false, false, false, true, true]);
    expect(howItWent(r, 5)[1]).toBe("3 right the first time, then 1 more after fixes.");
  });

  it("passes at the target, and a miss below it can be fixed twice at most", () => {
    const four = asked([right], [right], [right], [right], [wrong()]);
    expect(readScorecard({ questions: four, target: 4, tries: 1 })).toMatchObject({
      step: "show",
      passed: true,
      canRetry: false,
    });
    expect(readScorecard({ questions: four, target: 5, tries: 1 })).toMatchObject({
      step: "fix",
      passed: false,
      canRetry: true,
    });
    const thrice = asked([right], [right], [right], [right], [wrong(), wrong(), wrong()]);
    expect(readScorecard({ questions: thrice, target: 5, tries: 3 }).canRetry).toBe(false);
  });

  it("groups the misses by what to fix, and says when nobody gave a reason", () => {
    const questions = asked([wrong()], [wrong("tool")], [right], [wrong("data")], [wrong("data")]);
    const { misses } = readScorecard({ questions, target: 5, tries: 1 });
    expect(toFix(questions, misses)).toEqual([
      { name: "Missing data", at: [3, 4] },
      { name: "Wrong tool", at: [1] },
      { name: "No reason yet", at: [0] },
    ]);
  });
});

describe("where a customer is", () => {
  const FACTS: JourneyFacts = {
    stage: "research_completed",
    researched: true,
    planned: true,
    begun: false,
    passed: false,
    liked: false,
  };
  const now = (o: Partial<JourneyFacts>) => readJourney({ ...FACTS, ...o }).now;
  const states = (o: Partial<JourneyFacts>) =>
    readJourney({ ...FACTS, ...o }).steps.map((s) => s.state);

  it("sends the video first, and runs the pilot only after a yes", () => {
    expect(now({ stage: "discovered", researched: false, planned: false })).toBe("research");
    expect(now({ planned: false })).toBe("plan");
    expect(now({})).toBe("video");
    expect(now({ stage: "contacted" })).toBe("yes");
    expect(now({ stage: "pilot_discussion" })).toBe("pilot");
    expect(now({ stage: "pilot_discussion", passed: true })).toBe("feedback");
    expect(now({ stage: "pilot_discussion", passed: true, liked: true })).toBe("teams");
  });

  it("doesn't count liking it as success while the pilot is below its target", () => {
    expect(now({ stage: "pilot_discussion", liked: true })).toBe("pilot");
  });

  it("marks a step nobody recorded instead of calling it done", () => {
    expect(states({ stage: "contacted", researched: false, planned: false })).toEqual([
      "done",
      "skipped",
      "skipped",
      "done",
      "now",
      "next",
      "next",
      "next",
    ]);
  });

  it("gives the real reason when there is nothing to send", () => {
    const why = (disposition: string, researchStatus: string) =>
      nothingToSend({ disposition, researchStatus });
    expect(why("prospect", "none")).toContain("Run research first");
    expect(why("prospect", "completed")).toContain("found no work");
    expect(why("out_of_scope", "completed")).toContain("out of scope");
  });

  it("has no next step after a no", () => {
    const { steps, now } = readJourney({ ...FACTS, stage: "lost" });
    expect(now).toBeNull();
    expect(steps[4]).toMatchObject({ key: "yes", state: "no" });
  });
});

describe("reading what they thought", () => {
  const said = (use: Answer["use"], share = true): Answer => ({
    use,
    share,
    helped: null,
    change: null,
  });

  it("needs more people who would keep it than people who wouldn't yet", () => {
    expect(readFeedback([])).toMatchObject({ liked: false, mayShare: false });
    expect(readFeedback([said("yes"), said("not_yet")]).liked).toBe(false);
    expect(readFeedback([said("yes"), said("yes"), said("no")]).liked).toBe(true);
  });

  it("shares the result only when everyone agreed", () => {
    expect(readFeedback([said("yes"), said("yes", false)]).mayShare).toBe(false);
  });

  it("asks again after a fix, so an earlier answer doesn't count", () => {
    const row = (scorecardId: string, tries: number) => ({ scorecardId, tries });
    const rows = [row("new", 2), row("new", 1), row("old", 2)];
    expect(aboutThisTry(rows, { _id: "new", tries: 2 })).toEqual([rows[0]]);
    expect(aboutThisTry(rows, undefined)).toEqual([]);
  });
});
