import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asUser } from "../tests/convexSupport";
import { setupCustomer } from "../tests/pageSupport";
import { api } from "./_generated/api";

const NOW = new Date("2026-11-20T10:00:00Z").getTime();
const day = (d: number) => new Date(`2026-11-${String(d).padStart(2, "0")}T00:00:00Z`).getTime();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const QUESTIONS = ["One?", "Two?", "Three?", "Four?", "Five?"];

async function setup() {
  const s = await setupCustomer();
  const { ana, one } = s;
  const stage = (to: "pilot_discussion" | "contacted") =>
    ana.mutation(api.organizations.setStage, { ...one, stage: to, note: null });
  return {
    ...s,
    stage,
    plan: () => ana.query(api.plans.forOrg, one),
    start: (step: "explore" | "evaluate" | "enterprise", startedAt = day(10)) =>
      ana.mutation(api.plans.start, { ...one, step, startedAt }),
    /** A scorecard with every question marked right. */
    pass: async () => {
      const old = await ana.query(api.pilots.get, one);
      await ana.mutation(api.pilots.saveQuestions, {
        ...one,
        questions: QUESTIONS,
        target: 4,
        start: true,
        after: old.cards[0]?._id ?? null,
      });
      const [card] = (await ana.query(api.pilots.get, one)).cards;
      if (!card) throw new Error("No card");
      for (const [question] of QUESTIONS.entries())
        await ana.mutation(api.pilots.mark, {
          workspaceId: one.workspaceId,
          id: card._id,
          question,
          right: true,
          why: null,
        });
    },
  };
}
const met = (plan: { needs: { key: string; met: boolean | null }[] }) =>
  Object.fromEntries(plan.needs.map((n) => [n.key, n.met]));

describe("their plan", () => {
  it("starts after they say yes, and goes in order", async () => {
    const { start, stage, plan, row } = await setup();
    await expect(start("explore")).rejects.toThrow("haven't said yes");
    await stage("pilot_discussion");
    await expect(start("evaluate")).rejects.toThrow("Explore comes first");
    await start("explore");
    await expect(start("explore")).rejects.toThrow("already begun");
    expect(await plan()).toMatchObject({ step: "explore", dates: { explore: day(10) } });
    await start("evaluate", day(18));
    await start("enterprise", day(19));
    expect((await plan()).step).toBe("enterprise");
    expect((await row()).stage).toBe("won");
  });

  it("only takes days that can be true", async () => {
    const { start, stage } = await setup();
    await stage("pilot_discussion");
    await expect(start("explore", NOW + 3_600_000)).rejects.toThrow("today or an earlier day");
    await expect(start("explore", Number.NaN)).rejects.toThrow("today or an earlier day");
    await start("explore", day(10));
    await expect(start("evaluate", day(9))).rejects.toThrow("after Explore began");
  });

  it("takes back a step that shouldn't have started, and keeps its price", async () => {
    const { ana, one, start, stage, plan, row } = await setup();
    await stage("pilot_discussion");
    await start("explore");
    await start("evaluate", day(11));
    await ana.mutation(api.plans.setPrice, { ...one, step: "enterprise", price: " Invented 1 " });
    await start("enterprise", day(12));
    await ana.mutation(api.plans.undo, one);
    expect(await plan()).toMatchObject({
      step: "evaluate",
      dates: { enterprise: null },
      prices: { enterprise: "Invented 1" },
    });
    expect((await row()).stage).toBe("pilot_discussion");
    await ana.mutation(api.plans.undo, one);
    // Somebody using Axon has said yes, whatever stage they were moved to by hand.
    await stage("contacted");
    expect((await plan()).mayStart).toBe(true);
    await ana.mutation(api.plans.undo, one);
    expect(await plan()).toMatchObject({ step: null, mayStart: false });
    await expect(ana.mutation(api.plans.undo, one)).rejects.toThrow("No step has begun");
  });

  it("shows what is missing, and calls it unknown rather than no", async () => {
    const { ana, one, start, stage, plan, pass } = await setup();
    await stage("pilot_discussion");
    await start("explore");
    expect(met(await plan())).toEqual({ passed: null, keep: null, security: null, price: null });
    await pass();
    await ana.mutation(api.pilots.setReady, { ...one, item: "security", detail: "Checked" });
    await ana.mutation(api.plans.setPrice, { ...one, step: "evaluate", price: "Invented 1" });
    expect(met(await plan())).toEqual({ passed: true, keep: null, security: true, price: true });
    await ana.mutation(api.plans.setPrice, { ...one, step: "evaluate", price: null });
    expect(met(await plan()).price).toBeNull();
  });

  it("asks for a new test once they use their own data", async () => {
    const { start, stage, plan, pass } = await setup();
    await stage("pilot_discussion");
    await start("explore");
    await pass();
    vi.setSystemTime(NOW + 1000);
    await start("evaluate", day(20));
    expect(met(await plan())).toEqual({ passed: null, keep: null, price: null });
    await pass();
    expect(met(await plan()).passed).toBe(true);
  });

  it("lists who is where, with everyone who said yes and hasn't started", async () => {
    const { ana, two, workspaceId, start, stage } = await setup();
    await stage("pilot_discussion");
    await start("explore");
    await ana.mutation(api.organizations.setStage, {
      ...two,
      stage: "pilot_discussion",
      note: null,
    });
    const list = await ana.query(api.plans.list, { workspaceId });
    expect(list.map(({ name, step }) => [name, step]).sort()).toEqual([
      ["Fixture Bio", "explore"],
      ["Second Bio", null],
    ]);
    await stage("contacted");
    await ana.mutation(api.organizations.setStage, { ...two, stage: "lost", note: null });
    expect((await ana.query(api.plans.list, { workspaceId })).map((o) => o.name)).toEqual([
      "Fixture Bio",
    ]);
  });

  it("is only changed by people who may", async () => {
    const { t, one, stage } = await setup();
    await stage("pilot_discussion");
    const args = { ...one, step: "explore" as const, startedAt: day(10) };
    await expect(asUser(t, "rev").mutation(api.plans.start, args)).rejects.toThrow("role");
    await expect(t.mutation(api.plans.start, args)).rejects.toThrow("Sign in required");
    await expect(asUser(t, "stranger").query(api.plans.forOrg, one)).rejects.toThrow("not found");
  });
});
