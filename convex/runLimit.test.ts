/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { MAX_REAL_RESEARCH_RUNS } from "../domain/research/budget";
import { asUser, newTest, seedMember, seedWorkspace } from "../tests/convexSupport";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

describe("research:setRunLimit (owner-run)", () => {
  it("raises only the limit, clamps to the code cap, never lowers, leaves spend alone", async () => {
    const t = newTest();
    const workspaceId = await seedWorkspace(t);
    await t.run((ctx) =>
      ctx.db.insert("aiBudget", {
        workspaceId,
        limitMicros: 5_000_000,
        spentMicros: 367_730,
        reservedMicros: 0,
        realRunsStarted: 3,
        realRunsLimit: 3,
        updatedAt: 0,
      }),
    );
    const up = await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 99 });
    expect(up).toEqual({ changed: true, realRunsLimit: MAX_REAL_RESEARCH_RUNS });
    const again = await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 99 });
    expect(again.changed).toBe(false);
    const lower = await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 1 });
    expect(lower).toEqual({ changed: false, realRunsLimit: MAX_REAL_RESEARCH_RUNS });
    const b = await t.run((ctx) => ctx.db.query("aiBudget").first());
    expect(b).toMatchObject({
      spentMicros: 367_730,
      reservedMicros: 0,
      realRunsStarted: 3,
      limitMicros: 5_000_000,
    });
  });

  it("raises the live workspace state 5/5 -> 10 with spend, reservations and history untouched", async () => {
    expect(MAX_REAL_RESEARCH_RUNS).toBe(10);
    const t = newTest();
    const workspaceId = await seedWorkspace(t);
    await seedMember(t, workspaceId, "admin1", ["admin"]);
    await t.run((ctx) =>
      ctx.db.insert("aiBudget", {
        workspaceId,
        limitMicros: 5_000_000,
        spentMicros: 749_776,
        reservedMicros: 0,
        realRunsStarted: 5,
        realRunsLimit: 5,
        updatedAt: 0,
      }),
    );
    const view = (await asUserBudget(t, workspaceId)) as Awaited<ReturnType<typeof asUserBudget>>;
    expect(view.canStart).toBe(false);
    expect(view.restrictions.map((r) => r.code)).toEqual(["run_allowance_exhausted"]);

    const first = await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 10 });
    expect(first).toEqual({ changed: true, realRunsLimit: 10 });
    const second = await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 10 });
    expect(second).toEqual({ changed: false, realRunsLimit: 10 });
    expect(await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 5 })).toEqual({
      changed: false,
      realRunsLimit: 10,
    });
    expect(await t.mutation(internal.research.setRunLimit, { workspaceId, limit: 500 })).toEqual({
      changed: false,
      realRunsLimit: 10,
    });
    const b = await t.run((ctx) => ctx.db.query("aiBudget").first());
    expect(b).toMatchObject({
      limitMicros: 5_000_000,
      spentMicros: 749_776,
      reservedMicros: 0,
      realRunsStarted: 5,
      realRunsLimit: 10,
    });
    const after = await asUserBudget(t, workspaceId);
    expect(after.canStart).toBe(true);
    expect(after.restrictions).toEqual([]);
    expect(after.remainingMicros).toBe(5_000_000 - 749_776);
  });

  it("a stored limit above the code cap is clamped on read, so the code constant stays the ceiling", async () => {
    const t = newTest();
    const workspaceId = await seedWorkspace(t);
    await seedMember(t, workspaceId, "admin1", ["admin"]);
    await t.run((ctx) =>
      ctx.db.insert("aiBudget", {
        workspaceId,
        limitMicros: 5_000_000,
        spentMicros: 0,
        reservedMicros: 0,
        realRunsStarted: 10,
        realRunsLimit: 99,
        updatedAt: 0,
      }),
    );
    const v = await asUserBudget(t, workspaceId);
    expect(v.realRunsLimit).toBe(10);
    expect(v.canStart).toBe(false);
  });
});

const asUserBudget = (t: ReturnType<typeof newTest>, workspaceId: Id<"workspaces">) =>
  asUser(t, "admin1").query(api.research.budgetStatus, { workspaceId });
