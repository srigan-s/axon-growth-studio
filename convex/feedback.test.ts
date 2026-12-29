import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_ANSWERS, type Use } from "../domain/feedback";
import { mapTeams, type TeamPaper } from "../domain/teams";
import { asUser, identity, ingest, newTest, paper, seed } from "../tests/convexSupport";
import { api } from "./_generated/api";

// Every organization, person, question and answer below is invented.
const QUESTIONS = ["One?", "Two?", "Three?", "Four?", "Five?"];
const ALL = QUESTIONS.map((_, i) => i);

// A page closes itself after 30 days. That is longer than a real timer here can hold, so it would fire at once.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"] });
  const { orgs } = await ingest(t, workspaceId, [
    { identity: identity("Fixture Bio"), sources: [paper(1)] },
  ]);
  const [org] = orgs;
  if (!org) throw new Error("No organization");
  const one = { workspaceId, organizationId: org._id };
  const ana = asUser(t, "ana");
  const said = () => ana.query(api.feedback.forOrg, one);
  const start = () =>
    ana.mutation(api.pilots.saveQuestions, {
      ...one,
      questions: QUESTIONS,
      target: 4,
      start: true,
      after: null,
    });
  const open = async () => {
    await ana.action(api.feedback.open, one);
    const { link } = await said();
    if (!link) throw new Error("No link");
    return link;
  };
  /** All the customer has is the link, so none of these calls carry an account. */
  const visit = async (token: string) => {
    const page = await t.query(api.feedback.read, { token });
    if (!page) throw new Error("The page isn't open");
    const at = { token, card: page.card, tries: page.tries };
    return {
      page,
      mark: (question: number, right = true) =>
        t.mutation(api.feedback.mark, { ...at, question, right, why: null }),
      send: (o: { who?: string; use?: Use; helped?: string; share?: boolean } = {}) =>
        t.mutation(api.feedback.send, {
          ...at,
          who: "person-one",
          use: "yes",
          helped: null,
          change: null,
          share: true,
          ...o,
        }),
    };
  };
  return { t, ana, one, workspaceId, said, start, open, visit };
}

describe("the customer's private page", () => {
  it("opens without an account, and shows nothing about how we see them", async () => {
    const { t, start, open, visit } = await setup();
    await start();
    const { page } = await visit((await open()).token);
    expect(Object.keys(page).sort()).toEqual(["card", "company", "questions", "target", "tries"]);
    expect(page).toMatchObject({ company: "Fixture Bio", target: 4, tries: 1 });
    expect(await t.query(api.feedback.read, { token: "guess" })).toBeNull();
  });

  it("waits for the first try, opens once, and can't be opened by a reviewer", async () => {
    const { t, ana, one, start, open } = await setup();
    await expect(open()).rejects.toThrow("Start the first try");
    await start();
    await expect(asUser(t, "rev").action(api.feedback.open, one)).rejects.toThrow(
      "Insufficient role",
    );
    await open();
    await expect(ana.action(api.feedback.open, one)).rejects.toThrow("already have an open page");
  });

  it("puts their marks on our scorecard, then takes one answer from each person", async () => {
    const { ana, one, said, start, open, visit } = await setup();
    await start();
    const { mark, send } = await visit((await open()).token);
    await mark(0, false);
    await expect(send()).rejects.toThrow("Mark every answer first");
    for (const q of ALL.slice(1)) await mark(q);
    const [card] = (await ana.query(api.pilots.get, one)).cards;
    expect(card?.questions.map((q) => q.marks[0]?.right)).toEqual([false, true, true, true, true]);
    await send({ use: "not_yet" });
    await send({ use: "yes", helped: "  The sources " });
    await send({ who: "person-two", use: "no" });
    const { answers } = await said();
    expect(answers.map((a) => [a.use, a.helped])).toEqual([
      ["no", null],
      ["yes", "The sources"],
    ]);
    expect(answers[0]).not.toHaveProperty("who");
  });

  it("refuses a page from an earlier try, and any page once it is closed", async () => {
    const { t, ana, workspaceId, start, open, visit } = await setup();
    await start();
    const { id, token } = await open();
    const first = await visit(token);
    for (const q of ALL) await first.mark(q, q > 1);
    await ana.mutation(api.pilots.askAgain, { workspaceId, id: first.page.card });
    await expect(first.mark(0)).rejects.toThrow("have changed");
    await expect(first.send()).rejects.toThrow("have changed");
    const second = await visit(token);
    await second.mark(0);
    await ana.mutation(api.feedback.turnOff, { workspaceId, id });
    expect(await t.query(api.feedback.read, { token })).toBeNull();
    await expect(second.mark(1)).rejects.toThrow("has closed");
  });

  it("takes nothing more once its 30 days are over", async () => {
    const { start, open, visit } = await setup();
    await start();
    const { token, closesAt } = await open();
    const { mark } = await visit(token);
    vi.setSystemTime(closesAt - 1);
    await mark(0);
    vi.setSystemTime(closesAt);
    await expect(mark(1)).rejects.toThrow("has closed");
  });

  it("stops taking new people at the limit, but lets the others change their answer", async () => {
    const { said, start, open, visit } = await setup();
    await start();
    const { mark, send } = await visit((await open()).token);
    for (const q of ALL) await mark(q);
    for (let i = 0; i < MAX_ANSWERS; i++) await send({ who: `person-${i}-of-many` });
    await expect(send({ who: "one-too-many" })).rejects.toThrow("all the answers it can");
    await send({ who: "person-0-of-many", use: "no" });
    expect((await said()).answers).toHaveLength(MAX_ANSWERS);
  });
});

describe("writing to their next team", () => {
  const by = (day: number, names: string, text: string): TeamPaper => ({
    url: `https://example.org/team-${day}`,
    date: `2026-01-${day}`,
    text,
    authors: names.split(" ").map((id) => ({ id, name: `Fixture ${id}` })),
  });
  /** Two teams, and A1 has published with both. */
  const PAPERS = [
    by(20, "A1 A2 A3", "We ran molecular docking."),
    by(19, "A1 A2 A3", "We ran molecular docking."),
    by(18, "B1 B2 B3", "We ran molecular dynamics."),
    by(17, "B1 B2 B3", "We ran molecular dynamics."),
    by(16, "A1 B1 B2 B3", "We ran molecular dynamics."),
  ];

  async function tried() {
    const all = await setup();
    const { teams, others } = mapTeams(PAPERS);
    const first = teams.findIndex((team) => team.work[0]?.key === "docking");
    expect(teams).toHaveLength(2);
    await all.t.run((ctx) =>
      ctx.db.insert("teamMaps", {
        ...all.one,
        running: false,
        startedAt: 0,
        readAt: 0,
        error: null,
        found: { teams, others, papers: 5, total: 5, since: "2023-06-01" },
      }),
    );
    await all.start();
    const theirs = await all.visit((await all.open()).token);
    const write = async () => {
      const id = await all.ana.mutation(api.outreach.createForTeam, {
        ...all.one,
        first,
        next: 1 - first,
      });
      return all.t.run((ctx) => ctx.db.get(id));
    };
    return { ...all, ...theirs, write };
  }

  it("waits until the pilot worked and most of them want to keep it", async () => {
    const { ana, workspaceId, mark, send, write } = await tried();
    for (const q of ALL) await mark(q);
    await expect(write()).rejects.toThrow("Wait until the first team");
    await send();
    await send({ who: "person-two", use: "not_yet" });
    await expect(write()).rejects.toThrow("Wait until the first team");
    await send({ who: "person-two", helped: "It showed its sources." });
    const draft = await write();
    expect(draft).toMatchObject({ kind: "next_team", status: "draft", recipient: null });
    expect(draft?.body).toContain("Axon got 5 right. One of them said: “It showed its sources.”");
    if (!draft) throw new Error("No draft");
    await ana.mutation(api.outreach.submit, { workspaceId, draftId: draft._id });
  });

  it("says nothing about the first team when one of them wants it kept private", async () => {
    const { mark, send, write } = await tried();
    for (const q of ALL) await mark(q);
    await send({ helped: "It showed its sources." });
    await send({ who: "person-two", share: false });
    const draft = await write();
    expect(draft?.body).not.toMatch(/another team|5 right|showed its sources/i);
    expect(draft?.body).toContain("molecular dynamics");
  });
});
