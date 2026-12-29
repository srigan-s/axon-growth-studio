import { describe, expect, it } from "vitest";
import { asUser, identity, ingest, newTest, paper, seed } from "../tests/convexSupport";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

// Every organization, question and request below is invented.
const QUESTIONS = ["One?", "Two?", "Three?", "Four?", "Five?"];

async function setup() {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"] });
  const { orgs } = await ingest(t, workspaceId, [
    { identity: identity("Fixture One Bio"), sources: [paper(1)] },
    { identity: identity("Fixture Two Bio"), sources: [paper(2)] },
  ]);
  const idOf = (name: string) => {
    const org = orgs.find((o) => o.name === name);
    if (!org) throw new Error(`No ${name}`);
    return { workspaceId, organizationId: org._id };
  };
  const ana = asUser(t, "ana");
  const one = idOf("Fixture One Bio");
  const get = () => ana.query(api.pilots.get, one);
  const card = async () => {
    const [first] = (await get()).cards;
    if (!first) throw new Error("No scorecard");
    return first;
  };
  const start = (after: Id<"scorecards"> | null = null, questions = QUESTIONS) =>
    ana.mutation(api.pilots.saveQuestions, { ...one, questions, target: 4, start: true, after });
  const mark = async (question: number, right: boolean, why: "data" | null = null) =>
    ana.mutation(api.pilots.mark, { workspaceId, id: (await card())._id, question, right, why });
  const again = async () =>
    ana.mutation(api.pilots.askAgain, { workspaceId, id: (await card())._id });
  return { t, ana, one, two: idOf("Fixture Two Bio"), workspaceId, get, card, start, mark, again };
}

describe("running a pilot", () => {
  it("starts empty, and locks the questions and the target when the first try starts", async () => {
    const { ana, one, get, card, start } = await setup();
    expect(await get()).toEqual({ ready: [], cards: [] });
    const draft = { ...one, questions: ["One?", " "], target: null, start: false, after: null };
    await ana.mutation(api.pilots.saveQuestions, draft);
    expect(await card()).toMatchObject({ tries: 0, target: null, agreedAt: null });
    await start();
    expect((await get()).cards).toHaveLength(1);
    expect(await card()).toMatchObject({ tries: 1, target: 4 });
    await expect(start()).rejects.toThrow("locked");
    await expect(ana.mutation(api.pilots.saveQuestions, draft)).rejects.toThrow("locked");
  });

  it("asks only the missed questions again, after every question has a mark", async () => {
    const { card, start, mark, again } = await setup();
    await start();
    for (const q of [0, 1, 2]) await mark(q, true);
    await mark(3, true);
    await mark(3, false, "data");
    await expect(again()).rejects.toThrow("can't be asked again");
    await mark(4, false);
    await again();
    await expect(mark(0, false)).rejects.toThrow("isn't being asked");
    await mark(3, true);
    const { questions, tries } = await card();
    expect(tries).toBe(2);
    expect(questions[3]?.marks).toEqual([
      { right: false, why: "data" },
      { right: true, why: null },
    ]);
    expect(questions[4]?.marks).toHaveLength(1);
  });

  it("keeps the earlier result when somebody starts again on purpose", async () => {
    const { get, card, start, mark } = await setup();
    await start();
    await mark(0, true);
    const first = (await card())._id;
    await start(first, [...QUESTIONS, "Six?"]);
    const { cards } = await get();
    expect(cards.map((c) => c.questions.length)).toEqual([6, 5]);
    expect(cards[1]?.questions[0]?.marks).toHaveLength(1);
  });

  it("ticks off what a pilot needs only with a name or a fact", async () => {
    const { ana, one, get } = await setup();
    const set = (detail: string | null) =>
      ana.mutation(api.pilots.setReady, { ...one, item: "data", detail });
    await expect(set("  ")).rejects.toThrow("Say who or what");
    await set("Public data only");
    await set("Public data first, then ten of their own");
    expect((await get()).ready).toMatchObject([
      { item: "data", detail: "Public data first, then ten of their own" },
    ]);
    await set(null);
    expect((await get()).ready).toEqual([]);
  });

  it("lets a reviewer look, but not change anything", async () => {
    const { t, one, start } = await setup();
    await start();
    const rev = asUser(t, "rev");
    expect((await rev.query(api.pilots.get, one)).cards).toHaveLength(1);
    await expect(
      rev.mutation(api.pilots.setReady, { ...one, item: "data", detail: "Theirs" }),
    ).rejects.toThrow("Insufficient role");
  });
});

describe("field notes", () => {
  it("lines up two organizations that ask for the same thing", async () => {
    const { ana, one, two, workspaceId } = await setup();
    await ana.mutation(api.asks.add, { ...one, ask: "Single sign-on" });
    await expect(ana.mutation(api.asks.add, { ...one, ask: "single sign on" })).rejects.toThrow(
      "already written down",
    );
    await ana.mutation(api.asks.add, { ...two, ask: "Single sign-on" });
    const asks = await ana.query(api.asks.list, { workspaceId });
    expect(asks.map((a) => a.company).sort()).toEqual(["Fixture One Bio", "Fixture Two Bio"]);
  });

  it("counts a merged record as the organization it became", async () => {
    const { ana, one, two, workspaceId, t } = await setup();
    await ana.mutation(api.asks.add, { ...one, ask: "Single sign-on" });
    await ana.mutation(api.asks.add, { ...two, ask: "Single sign-on" });
    await t.run((ctx) => ctx.db.patch(two.organizationId, { duplicateOf: one.organizationId }));
    const asks = await ana.query(api.asks.list, { workspaceId });
    expect(new Set(asks.map((a) => a.organizationId))).toEqual(new Set([one.organizationId]));
  });

  it("removes a line, but not from another workspace", async () => {
    const { t, ana, one, workspaceId } = await setup();
    await ana.mutation(api.asks.add, { ...one, ask: "Single sign-on" });
    const [ask] = await ana.query(api.asks.list, { workspaceId });
    if (!ask) throw new Error("No request");
    const other = await seed(t, { eve: ["admin"] });
    const eve = asUser(t, "eve");
    await expect(
      eve.mutation(api.asks.remove, { workspaceId: other, id: ask.id }),
    ).rejects.toThrow();
    await ana.mutation(api.asks.remove, { workspaceId, id: ask.id });
    expect(await ana.query(api.asks.list, { workspaceId })).toEqual([]);
  });
});
