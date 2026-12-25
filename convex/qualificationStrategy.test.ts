/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fingerprintKey } from "../domain/outreach/types";
import {
  cloneSettings,
  DEFAULT_POLICY_KEY,
  DEFAULT_SETTINGS,
  policyKeyOf,
  type StrategySettings,
} from "../domain/qualification/config";
import {
  asUser,
  newTest,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  type T,
} from "../tests/convexSupport";
import { fixtureBytes } from "../tests/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

let t: T;
let ws: Id<"workspaces">;
const admin = () => asUser(t, "admin1");

const only = (weights: Partial<Record<keyof StrategySettings, number>>): StrategySettings => {
  const out = cloneSettings(DEFAULT_SETTINGS);
  for (const k of Object.keys(out) as (keyof StrategySettings)[]) {
    const w = weights[k];
    out[k] =
      w === undefined ? { enabled: false, weight: out[k].weight } : { enabled: true, weight: w };
  }
  return out;
};
const rows = () => t.run((ctx) => ctx.db.query("qualificationStrategies").collect());
const active = (who = admin()) => who.query(api.qualificationStrategy.active, { workspaceId: ws });
const save = (dimensions: StrategySettings, expectedRevision: number, who = admin()) =>
  who.mutation(api.qualificationStrategy.save, { workspaceId: ws, expectedRevision, dimensions });
const reset = (expectedRevision: number, who = admin()) =>
  who.mutation(api.qualificationStrategy.reset, { workspaceId: ws, expectedRevision });
const list = () =>
  admin().query(api.organizations.list, { workspaceId: ws, status: "active", limit: 50 });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => okBytes(fixtureBytes())),
  );
  t = newTest();
  ws = await seedWorkspace(t);
  await seedMember(t, ws, "admin1", ["admin", "analyst", "reviewer"]);
  await seedMember(t, ws, "analyst1", ["analyst"]);
  await seedMember(t, ws, "viewer1", ["reviewer"]);
  await runImport(t, ws, fixtureBytes());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("default strategy and revision initialization", () => {
  it("a workspace with no saved strategy reads the implicit default revision 0 and writes nothing", async () => {
    const a = await active();
    expect(a).toMatchObject({
      revision: 0,
      isDefault: true,
      canEdit: true,
      policyKey: DEFAULT_POLICY_KEY,
    });
    expect(a.settings).toEqual(DEFAULT_SETTINGS);
    expect(await rows()).toHaveLength(0);
  });
  it("members read the strategy but only admins can edit; non-members are rejected", async () => {
    expect((await active(asUser(t, "viewer1"))).canEdit).toBe(false);
    await expect(active(asUser(t, "stranger"))).rejects.toThrow();
  });
  it("the default scores the same as before any strategy exists (compatibility)", async () => {
    const before = await list();
    await save(DEFAULT_SETTINGS, 0); // identical to the default: no new revision
    expect(await rows()).toHaveLength(0);
    const after = await list();
    expect(after.items.map((i) => [i.externalId, i.q.coverage, i.q.observedFit])).toEqual(
      before.items.map((i) => [i.externalId, i.q.coverage, i.q.observedFit]),
    );
  });
});

describe("saving, resetting and immutability", () => {
  it("the first save creates revision 1; later saves insert new rows and never patch old ones", async () => {
    const first = await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    expect(first).toMatchObject({ revision: 1, changed: true });
    const snapshot = (await rows()).find((r) => r.revision === 1);
    const second = await save(only({ vbc: 50, financial: 50 }), 1);
    expect(second.revision).toBe(2);
    const all = await rows();
    expect(all.map((r) => r.revision).sort()).toEqual([1, 2]);
    expect(all.find((r) => r.revision === 1)).toEqual(snapshot); // untouched
    expect((await active()).revision).toBe(2);
    expect(await policyKeyOf(only({ vbc: 50, financial: 50 }))).toBe((await active()).policyKey);
  });
  it("reset inserts a NEW revision holding the defaults; history is kept and the key returns to the default", async () => {
    await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    const r = await reset(1);
    expect(r).toMatchObject({ revision: 2, changed: true, policyKey: DEFAULT_POLICY_KEY });
    const all = await rows();
    expect(all).toHaveLength(2);
    expect(all.find((x) => x.revision === 1)?.kind).toBe("saved");
    expect(all.find((x) => x.revision === 2)?.kind).toBe("reset");
    expect((await active()).isDefault).toBe(true);
    // Same semantics as the implicit default, different revision identity.
    expect((await active()).policyKey).toBe(DEFAULT_POLICY_KEY);
    expect((await active()).revision).toBe(2);
    // Resetting an already-default strategy is a no-op.
    expect(await reset(2)).toMatchObject({ revision: 2, changed: false });
    expect(await rows()).toHaveLength(2);
  });
  it("records an audit event per change without personal data", async () => {
    await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    await reset(1);
    const events = await t.run((ctx) => ctx.db.query("auditEvents").collect());
    const mine = events.filter((e) => e.action.startsWith("qualification.strategy_"));
    expect(mine.map((e) => e.action)).toEqual([
      "qualification.strategy_saved",
      "qualification.strategy_reset",
    ]);
    expect(mine.every((e) => /^policy=[0-9a-f]{12}$/.test(e.details ?? ""))).toBe(true);
  });
});

describe("server-side validation and concurrency", () => {
  it("rejects invalid distributions without writing anything", async () => {
    const bad = [
      only({ vbc: 40, need: 30, scale: 29 }), // 99
      only({ vbc: 40, need: 30, scale: 31 }), // 101
      only({}), // all disabled
      { ...DEFAULT_SETTINGS, need: { enabled: true, weight: 24.5 } },
      { ...DEFAULT_SETTINGS, need: { enabled: true, weight: 26 } },
    ];
    for (const dims of bad) {
      await expect(save(dims as StrategySettings, 0)).rejects.toThrow();
    }
    expect(await rows()).toHaveLength(0);
    expect((await active()).revision).toBe(0);
  });
  it("is admin only: analysts and reviewers cannot save or reset", async () => {
    for (const who of ["analyst1", "viewer1", "stranger"]) {
      await expect(save(only({ vbc: 50, financial: 50 }), 0, asUser(t, who))).rejects.toThrow();
      await expect(reset(0, asUser(t, who))).rejects.toThrow();
    }
    expect(await rows()).toHaveLength(0);
  });
  it("a stale expectedRevision is rejected and nothing is overwritten", async () => {
    await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    await expect(save(only({ vbc: 50, financial: 50 }), 0)).rejects.toThrow(/stale_revision/);
    await expect(reset(0)).rejects.toThrow(/stale_revision/);
    expect(await rows()).toHaveLength(1);
  });
  it("two concurrent saves against the same revision: exactly one wins", async () => {
    const results = await Promise.allSettled([
      save(only({ vbc: 40, need: 30, scale: 30 }), 0),
      save(only({ vbc: 50, financial: 50 }), 0),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
  });
  it("workspaces are isolated: another workspace's admin cannot read or change this strategy", async () => {
    await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    const ws2 = await seedWorkspace(t, "Other");
    await seedMember(t, ws2, "admin2", ["admin"]);
    const other = asUser(t, "admin2");
    await expect(
      other.query(api.qualificationStrategy.active, { workspaceId: ws }),
    ).rejects.toThrow();
    await expect(
      other.mutation(api.qualificationStrategy.save, {
        workspaceId: ws,
        expectedRevision: 1,
        dimensions: only({ vbc: 50, financial: 50 }),
      }),
    ).rejects.toThrow();
    // The other workspace still reads the default.
    const mine = await other.query(api.qualificationStrategy.active, { workspaceId: ws2 });
    expect(mine).toMatchObject({ revision: 0, isDefault: true });
  });
});

describe("every consumer scores under the same active strategy", () => {
  it("the directory reflects the saved strategy and detail agrees with the list", async () => {
    // Fixture organizations have roster data only; an Enhanced-track one has VBC known (weight 20).
    const before = (await list()).items.find((i) => i.q.coverage === 20);
    if (!before) throw new Error("fixture has no Enhanced-track organization");
    // VBC weight 40 plus scale and need (both unknown in the fixture): coverage follows the weights.
    await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    const after = await list();
    const row = after.items.find((i) => i.externalId === before.externalId);
    expect(row?.q.coverage).toBe(40);
    const detail = await admin().query(api.organizations.get, {
      workspaceId: ws,
      organizationId: before._id,
    });
    expect(detail.qualification.coverage).toBe(row?.q.coverage);
    expect(detail.qualification.policyVersion).toBe((await active()).policyKey);
    expect(detail.qualification.strategyRevision).toBe(1);
    // Disabling VBC removes it from coverage entirely (disabled is not unknown).
    await save(only({ need: 50, scale: 50 }), 1);
    const off = await list();
    expect(off.items.every((i) => i.q.coverage === 0)).toBe(true);
  });
  it("discovery batches and review decisions record the policy key and revision they used", async () => {
    const orgs = await t.run((ctx) => ctx.db.query("organizations").take(2));
    const first = orgs[0];
    if (!first) throw new Error("no organization");
    await admin().mutation(api.discovery.review, {
      workspaceId: ws,
      organizationId: first._id,
      decision: "saved",
    });
    await save(only({ vbc: 40, need: 30, scale: 30 }), 0);
    const strategyKey = (await active()).policyKey;
    const batch = await admin().mutation(api.discovery.run, {
      workspaceId: ws,
      requestKey: "request-key-strategy-1-padding",
      strategy: {
        presetId: "established_vbc",
        states: [],
        track: "any",
        minScaleTier: 0,
        requireEarnedSavings: false,
        requireDifferentiatedVbc: false,
        batchSize: 5,
        explorationPct: 100,
      },
    });
    const doc = await t.run((ctx) => ctx.db.get(batch.batchId));
    expect(doc).toMatchObject({ policyVersion: strategyKey, strategyRevision: 1 });
    await admin().mutation(api.discovery.review, {
      workspaceId: ws,
      organizationId: first._id,
      decision: "reopened",
    });
    const reviews = await t.run((ctx) => ctx.db.query("accountReviews").collect());
    const byTime = [...reviews].sort((a, b) => a.at - b.at);
    // The earlier decision keeps the policy in force when it was made; the later one carries the new key.
    expect(byTime[0]).toMatchObject({ policyVersion: DEFAULT_POLICY_KEY, strategyRevision: 0 });
    expect(byTime[byTime.length - 1]).toMatchObject({
      policyVersion: strategyKey,
      strategyRevision: 1,
    });
  });
  it("a strategy change alters the evidence fingerprint, so existing approvals go stale", async () => {
    const base = {
      researchRunId: "r1",
      numerator: 1000,
      coverage: 50,
      dimensions: "need:strong",
      eligibleKey: "f1",
    };
    const a = fingerprintKey({ ...base, policyVersion: DEFAULT_POLICY_KEY });
    const b = fingerprintKey({
      ...base,
      policyVersion: await policyKeyOf(only({ vbc: 40, need: 30, scale: 30 })),
    });
    expect(a).not.toBe(b);
  });
});
