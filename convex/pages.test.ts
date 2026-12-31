import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_FROM_ONE, MAX_QUESTIONS, MAX_VISITORS } from "../domain/customerPage";
import { DAY_MS } from "../domain/plans";
import { asUser } from "../tests/convexSupport";
import { setupCustomer } from "../tests/pageSupport";
import { api } from "./_generated/api";

// A page closes itself after 90 days, which is longer than a real timer here can hold.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-02T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const ONE = "visitor-one";
const TWO = "visitor-two";

async function setup() {
  const s = await setupCustomer();
  const page = await s.open();
  const { token } = page;
  /** All they have is the link, so none of these calls carry an account. */
  const as = (who: string) => ({
    visit: () => s.t.mutation(api.pages.visit, { token, who }),
    answer: (answer: "yes" | "later" | "no", o: { wait?: number; note?: string } = {}) =>
      s.t.mutation(api.pages.answer, {
        token,
        who,
        answer,
        wait: o.wait ?? null,
        note: o.note ?? null,
      }),
    share: () => s.t.mutation(api.pages.share, { token, who }),
    ask: (text: string) => s.t.mutation(api.pages.ask, { token, who, text }),
    thread: () => s.t.query(api.pages.thread, { token, who }),
  });
  return { ...s, page, token, as, one_: as(ONE), two_: as(TWO) };
}

describe("a company's page", () => {
  it("opens without an account and says nothing about how we see them", async () => {
    const { t, token, one, workspaceId } = await setup();
    const page = await t.query(api.pages.read, { token });
    expect(page?.film.company).toBe("Fixture Bio");
    expect(page?.film.sources.map((s) => s.title)).toEqual(["Fixture paper 1"]);
    const sent = JSON.stringify(page);
    for (const secret of ["score", "71", "private guess", "confidence", "disposition", "price"])
      expect(sent).not.toContain(secret);
    expect(sent).not.toContain(one.organizationId);
    expect(sent).not.toContain(workspaceId);
    expect(await t.query(api.pages.read, { token: "guess" })).toBeNull();
  });

  it("is only made by people who may, about a match that has a video, one at a time", async () => {
    const { t, one, two, ana, open } = await setupCustomer();
    const make = (user: ReturnType<typeof asUser>, at = one, capabilityKey = "docking") =>
      user.action(api.pages.open, { ...at, capabilityKey });
    await expect(make(asUser(t, "rev"))).rejects.toThrow("Insufficient role");
    await expect(make(asUser(t, "stranger"))).rejects.toThrow("Workspace not found");
    await expect(make(ana, one, "admet")).rejects.toThrow("no video");
    await expect(make(ana, two)).rejects.toThrow("no video");
    await open();
    await expect(make(ana)).rejects.toThrow("already have a page");
  });

  it("closes when we say so, and by itself after 90 days", async () => {
    const { t, ana, workspaceId, page, token, one_, open } = await setup();
    await ana.mutation(api.pages.turnOff, { workspaceId, id: page.id });
    expect(await t.query(api.pages.read, { token })).toBeNull();
    await expect(one_.ask("Is it free?")).rejects.toThrow("closed");
    const again = await open();
    expect(again.token).not.toBe(token);
    vi.advanceTimersByTime(90 * DAY_MS + 1000);
    await t.finishInProgressScheduledFunctions();
    expect(await t.query(api.pages.read, { token: again.token })).toBeNull();
  });

  it("keeps what they told us when new research leaves nothing to show them", async () => {
    const { t, token, one_, said } = await setup();
    await one_.answer("yes");
    expect((await said()).page?.shows).toBe("docking");
    await t.run(async (ctx) => {
      for (const o of await ctx.db.query("opportunities").collect()) await ctx.db.delete(o._id);
    });
    expect(await t.query(api.pages.read, { token })).toBeNull();
    const left = await said();
    expect(left.page).toMatchObject({ open: true, shows: null });
    expect(left.answers).toMatchObject([{ answer: "yes" }]);
  });

  it("suggests other first questions once their free weeks have begun", async () => {
    const { t, ana, one, token, one_ } = await setup();
    const starts = async () => (await t.query(api.pages.read, { token }))?.starts;
    expect(await starts()).toContain("Is it free to try?");
    await one_.answer("yes");
    await ana.mutation(api.plans.start, { ...one, step: "explore", startedAt: Date.now() });
    expect(await starts()).toContain("Where are we now?");
    expect(await starts()).not.toContain("Is it free to try?");
  });

  it("counts people once, and the first one shows our message arrived", async () => {
    const { one_, two_, said, row } = await setup();
    expect((await row()).stage).toBe("discovered");
    await one_.visit();
    await one_.visit();
    await two_.visit();
    expect((await said()).page?.people).toBe(2);
    expect((await row()).stage).toBe("contacted");
  });

  it("stops counting before a leaked link can fill it", async () => {
    const { t, token, as, said } = await setup();
    for (let i = 0; i < MAX_VISITORS + 2; i++)
      await t.mutation(api.pages.visit, { token, who: `visitor-${i}` });
    expect((await said()).page?.people).toBe(MAX_VISITORS);
    await expect(as("one-too-many").answer("yes")).rejects.toThrow("Too many people");
    await expect(as("x").visit()).rejects.toThrow("Reload");
  });
});

describe("what they answer", () => {
  it("moves the company by itself when they say yes", async () => {
    const { t, one, one_, said, row } = await setup();
    await one_.answer("yes", { note: "  One of our public targets  " });
    expect((await row()).stage).toBe("pilot_discussion");
    expect((await said()).answers).toMatchObject([
      { answer: "yes", note: "One of our public targets", again: null },
    ]);
    const events = await t.run((ctx) =>
      ctx.db
        .query("pipelineEvents")
        .withIndex("by_org", (q) => q.eq("organizationId", one.organizationId))
        .collect(),
    );
    expect(events.at(-1)).toMatchObject({ actor: "customer:link", to: "pilot_discussion" });
    expect(events.at(-1)?.note).toContain("One of our public targets");
  });

  it("sets a day to ask again, and forgets it once they say yes", async () => {
    const { one_, row } = await setup();
    await one_.answer("later", { wait: 30 });
    expect(await row()).toMatchObject({
      stage: "contacted",
      followUpDate: "2026-12-02",
      nextAction: "Ask them again",
    });
    await one_.answer("yes");
    expect(await row()).toMatchObject({
      stage: "pilot_discussion",
      followUpDate: null,
      nextAction: null,
    });
  });

  it("only takes the two waits it offers", async () => {
    const { one_, row } = await setup();
    await one_.answer("later", { wait: 7 });
    expect((await row()).followUpDate).toBeNull();
  });

  it("keeps our own next step when they say not now", async () => {
    const { ana, one, one_, row } = await setup();
    await ana.mutation(api.organizations.updateTracking, {
      ...one,
      owner: null,
      nextAction: "Call the lab",
      followUpDate: null,
    });
    await one_.answer("later", { wait: 90 });
    expect(await row()).toMatchObject({ nextAction: "Call the lab", followUpDate: "2027-01-31" });
    await one_.answer("yes");
    expect((await row()).nextAction).toBe("Call the lab");
  });

  it("closes them when they ask not to be asked again, unless a colleague said otherwise", async () => {
    const { one_, two_, row } = await setup();
    await one_.answer("no");
    expect((await row()).stage).toBe("lost");
    await two_.answer("yes");
    expect((await row()).stage).toBe("pilot_discussion");
    await one_.answer("no");
    expect((await row()).stage).toBe("pilot_discussion");
    await two_.answer("later");
    expect((await row()).stage).toBe("contacted");
  });

  it("never undoes what one of us recorded", async () => {
    const { ana, one, one_, row } = await setup();
    await ana.mutation(api.organizations.setStage, {
      ...one,
      stage: "pilot_discussion",
      note: "They said yes on a call",
    });
    await one_.answer("no");
    expect((await row()).stage).toBe("pilot_discussion");
    await one_.answer("later", { wait: 30 });
    expect((await row()).stage).toBe("pilot_discussion");
    await ana.mutation(api.organizations.setStage, { ...one, stage: "won", note: null });
    await one_.answer("yes");
    expect((await row()).stage).toBe("won");
  });

  it("treats passing it to a colleague as passing it on, not as an answer", async () => {
    const { one_, said, row } = await setup();
    await one_.answer("yes");
    await one_.share();
    await one_.share();
    expect((await one_.thread())?.answer).toBe("yes");
    expect((await said()).page?.shared).toBe(1);
    expect((await row()).stage).toBe("pilot_discussion");
  });

  it("refuses a note that is too long", async () => {
    const { one_, row } = await setup();
    await expect(one_.answer("yes", { note: "x".repeat(201) })).rejects.toThrow("under 200");
    expect((await row()).stage).toBe("discovered");
  });
});

describe("what they ask", () => {
  it("answers from the public pages and keeps each visitor's questions apart", async () => {
    const { one_, two_ } = await setup();
    await one_.ask("Is it free to try?");
    const [q] = (await one_.thread())?.questions ?? [];
    expect(q).toMatchObject({ status: "answered", reply: null });
    expect(q?.said[0]?.from?.url).toBe("https://www.mirrorphysics.com/pricing");
    expect((await two_.thread())?.questions).toEqual([]);
  });

  it("passes on what it can't answer, and shows our reply on their page", async () => {
    const { t, ana, workspaceId, one_, two_, said } = await setup();
    await one_.ask("Will you come to our office in March?");
    const [mine] = (await said()).questions;
    if (!mine) throw new Error("No question");
    expect(mine).toMatchObject({ status: "waiting", reply: null });
    const answer = (user: ReturnType<typeof asUser>, reply: string) =>
      user.mutation(api.pages.reply, { workspaceId, id: mine.id, reply });
    await expect(answer(asUser(t, "rev"), "Yes")).rejects.toThrow("Insufficient role");
    await expect(answer(ana, "  ")).rejects.toThrow("1 to 600");
    await answer(ana, " Yes, the second week works. ");
    expect((await one_.thread())?.questions).toMatchObject([
      { status: "answered", reply: "Yes, the second week works." },
    ]);
    expect((await two_.thread())?.questions).toEqual([]);
  });

  it("stops waiting for us when they tap the question they meant", async () => {
    const { t, token, one_, two_ } = await setup();
    await one_.ask("Will you come to our office in March?");
    const [first] = (await one_.thread())?.questions ?? [];
    if (!first) throw new Error("No question");
    const next = (who: string) =>
      t.mutation(api.pages.ask, { token, who, text: "Is it free to try?", instead: first.id });
    await next(TWO);
    expect((await one_.thread())?.questions[0]?.status).toBe("waiting");
    await next(ONE);
    // The first one stops promising that a person will answer it.
    expect((await one_.thread())?.questions).toMatchObject([
      { status: "answered", said: [], next: [] },
      { status: "answered", text: "Is it free to try?" },
    ]);
    expect((await two_.thread())?.questions).toHaveLength(1);
  });

  it("lets them ask for a person when the answer missed, but only on their own question", async () => {
    const { t, token, one_, said } = await setup();
    await one_.ask("Is it free to try?");
    const [q] = (await said()).questions;
    if (!q) throw new Error("No question");
    await expect(t.mutation(api.pages.passOn, { token, who: TWO, id: q.id })).rejects.toThrow(
      "Not found",
    );
    await t.mutation(api.pages.passOn, { token, who: ONE, id: q.id });
    expect((await said()).questions[0]?.status).toBe("waiting");
  });

  it("puts waiting questions on our overview and says the customer did it", async () => {
    const { ana, workspaceId, one_ } = await setup();
    await one_.ask("Is it free to try?");
    await one_.ask("Will you come to our office in March?");
    expect((await ana.query(api.dashboard.overview, { workspaceId })).waiting).toMatchObject([
      { name: "Fixture Bio", questions: 1 },
    ]);
    const events = await ana.query(api.dashboard.activity, { workspaceId });
    expect(events.find((e) => e.action === "page.visited")?.actor).toBe("The customer");
  });

  it("has limits, for one person and for the whole page", async () => {
    const { one_, as } = await setup();
    await expect(one_.ask("  ")).rejects.toThrow("between 1 and 300");
    await expect(one_.ask("x".repeat(301))).rejects.toThrow("between 1 and 300");
    for (let i = 0; i < MAX_FROM_ONE; i++) await one_.ask("Is it free?");
    await expect(one_.ask("Is it free?")).rejects.toThrow("all this page can take");
    for (let i = MAX_FROM_ONE; i < MAX_QUESTIONS; i++)
      await as(`visitor-${Math.floor(i / 10)}`).ask("Is it free?");
    await expect(as(TWO).ask("Is it free?")).rejects.toThrow("all this page can take");
  });

  it("keeps their questions from other workspaces and from people without an account", async () => {
    const { t, one } = await setup();
    await expect(t.query(api.pages.forOrg, one)).rejects.toThrow("Sign in required");
    await expect(asUser(t, "stranger").query(api.pages.forOrg, one)).rejects.toThrow(
      "Workspace not found",
    );
  });
});
