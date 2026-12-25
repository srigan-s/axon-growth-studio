/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_STRATEGY, type Strategy } from "../domain/discovery/strategy";
import { DEFAULT_POLICY_KEY } from "../domain/qualification/config";
import {
  asUser,
  colIndex,
  mutateFixture,
  newTest,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  stubFetch,
  type T,
} from "../tests/convexSupport";
import { fixtureBytes } from "../tests/helpers";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";

// Discovery must load the scoring enrichment once per operation (the Block G Overview regression
// was a per-organization read). Counted here because fixture-sized data never reaches the time limit.
const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("./enrichmentRead", async (importOriginal) => {
  const real = await importOriginal<typeof import("./enrichmentRead")>();
  return {
    ...real,
    loadEnrichment: (...args: Parameters<typeof real.loadEnrichment>) => {
      loads.count += 1;
      return real.loadEnrichment(...args);
    },
  };
});

/** The fixture workspace has roster records only, so scale and savings filters are off here; the
 * selection logic itself is covered with full CMS-shaped candidates in tests/discovery.test.ts. */
const OPEN: Strategy = {
  ...DEFAULT_STRATEGY,
  minScaleTier: 0,
  requireEarnedSavings: false,
  requireDifferentiatedVbc: false,
  batchSize: 10,
  explorationPct: 100,
};

let t: T;
let ws: Id<"workspaces">;
let key = 0;
const rk = () => `request-key-${++key}-padding`;
const admin = () => asUser(t, "admin1");
const count = (
  table: "discoveryBatches" | "discoveryItems" | "accountReviews" | "shortlist" | "researchRuns",
) => t.run(async (ctx) => (await ctx.db.query(table).collect()).length);
const run = (strategy: Strategy = OPEN, requestKey = rk()) =>
  admin().mutation(api.discovery.run, { workspaceId: ws, strategy, requestKey });
const itemsOf = (batchId: Id<"discoveryBatches">) =>
  t.run((ctx) =>
    ctx.db
      .query("discoveryItems")
      .withIndex("by_batch_rank", (q) => q.eq("batchId", batchId))
      .collect(),
  );
const review = (
  organizationId: Id<"organizations">,
  decision: "escalated" | "saved" | "dismissed" | "reopened",
  extra = {},
) =>
  admin().mutation(api.discovery.review, { workspaceId: ws, organizationId, decision, ...extra });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => okBytes(fixtureBytes())),
  );
  t = newTest();
  ws = await seedWorkspace(t);
  await seedMember(t, ws, "admin1", ["admin", "analyst", "reviewer"]);
  await seedMember(t, ws, "viewer1", ["reviewer"]);
  await runImport(t, ws, fixtureBytes());
  loads.count = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("discovery batch creation", () => {
  it("creates a persisted, deterministic batch with its strategy, policy, snapshots and rationale", async () => {
    const a = await run();
    expect(a.outcome).toBe("created");
    const batch = (await t.run((ctx) => ctx.db.get(a.batchId))) as Doc<"discoveryBatches">;
    expect(batch.strategy).toMatchObject({ batchSize: 10, explorationPct: 100 });
    expect(batch.strategyVersion).toBe("discovery-strategy-v2");
    expect(batch.policyVersion).toBe(DEFAULT_POLICY_KEY);
    expect(batch.strategyRevision).toBe(0);
    expect(batch.snapshotIds.length).toBeGreaterThan(0);
    expect(batch.resultCount).toBe(10);
    const items = await itemsOf(a.batchId);
    expect(items.map((i) => i.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(items.every((i) => i.category === "exploration" && i.rationale.length > 0)).toBe(true);
    // Same inputs on a fresh workspace pick the same accounts in the same order.
    const other = newTest();
    const ws2 = await seedWorkspace(other);
    await seedMember(other, ws2, "admin1", ["admin", "analyst"]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => okBytes(fixtureBytes())),
    );
    await runImport(other, ws2, fixtureBytes());
    const b = await asUser(other, "admin1").mutation(api.discovery.run, {
      workspaceId: ws2,
      strategy: OPEN,
      requestKey: rk(),
    });
    const second = await other.run((ctx) =>
      ctx.db
        .query("discoveryItems")
        .withIndex("by_batch_rank", (q) => q.eq("batchId", b.batchId))
        .collect(),
    );
    expect(second.map((i) => i.externalId)).toEqual(items.map((i) => i.externalId));
  });

  it("reports an honest empty batch when the strategy matches nothing", async () => {
    const r = await run({ ...OPEN, requireEarnedSavings: true, minScaleTier: 75 });
    const batch = (await t.run((ctx) => ctx.db.get(r.batchId))) as Doc<"discoveryBatches">;
    expect(batch.resultCount).toBe(0);
    expect(batch.notes.join(" ")).toMatch(/Returned 0 of 10/);
  });

  it("makes no model or research call and never touches the budget", async () => {
    await run();
    expect(await count("researchRuns")).toBe(0);
    expect(await t.run((ctx) => ctx.db.query("aiBudget").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("aiUsageEvents").collect())).toHaveLength(0);
  });

  it("loads the scoring enrichment exactly once", async () => {
    await run();
    expect(loads.count).toBe(1);
    loads.count = 0;
    await admin().query(api.discovery.inbox, { workspaceId: ws });
    expect(loads.count).toBe(1);
  });
});

describe("idempotency and overlapping requests", () => {
  it("a retried request key returns the same batch without a duplicate", async () => {
    const key1 = rk();
    const a = await run(OPEN, key1);
    const b = await run(OPEN, key1);
    expect(b).toEqual({ batchId: a.batchId, outcome: "same_request" });
    expect(await count("discoveryBatches")).toBe(1);
  });

  it("a new request with nothing relevant changed returns the existing batch", async () => {
    const a = await run();
    const b = await run();
    expect(b.outcome).toBe("unchanged");
    expect(b.batchId).toBe(a.batchId);
    expect(await count("discoveryBatches")).toBe(1);
  });

  it("concurrent requests leave one consistent batch", async () => {
    const results = await Promise.all([run(), run(), run()]);
    expect(new Set(results.map((r) => r.batchId)).size).toBe(1);
    expect(await count("discoveryBatches")).toBe(1);
    expect(await count("discoveryItems")).toBe(10);
  });

  it("a changed strategy creates a new batch", async () => {
    const a = await run();
    const b = await run({ ...OPEN, batchSize: 5 });
    expect(b.outcome).toBe("created");
    expect(b.batchId).not.toBe(a.batchId);
  });

  it("after a review decision a new batch advances to accounts that were not surfaced before", async () => {
    const a = await run();
    const first = await itemsOf(a.batchId);
    await review(first[0]?.organizationId as Id<"organizations">, "saved", { batchId: a.batchId });
    const b = await run();
    expect(b.outcome).toBe("created");
    const next = await itemsOf(b.batchId);
    const seen = new Set(first.map((i) => String(i.organizationId)));
    expect(next.every((i) => !seen.has(String(i.organizationId)))).toBe(true);
    expect(await count("discoveryBatches")).toBe(2);
  });
});

describe("review decisions and shortlist", () => {
  async function firstOrg() {
    const a = await run();
    const items = await itemsOf(a.batchId);
    return { batchId: a.batchId, id: items[0]?.organizationId as Id<"organizations"> };
  }
  const stateOf = async (id: Id<"organizations">) =>
    (await admin().query(api.discovery.inbox, { workspaceId: ws })).rows.find(
      (r) => r.key === String(id),
    )?.review.state;

  it("save adds to the shortlist; the star and Shortlist agree; unstar returns it to review", async () => {
    const { id, batchId } = await firstOrg();
    await review(id, "saved", { batchId });
    expect(await count("shortlist")).toBe(1);
    expect(await stateOf(id)).toBe("saved");
    expect(
      await admin().query(api.workspaceViews.isShortlisted, {
        workspaceId: ws,
        organizationId: id,
      }),
    ).toBe(true);
    const toggled = await admin().mutation(api.workspaceViews.toggleShortlist, {
      workspaceId: ws,
      organizationId: id,
    });
    expect(toggled.shortlisted).toBe(false);
    expect(await count("shortlist")).toBe(0);
    expect(await stateOf(id)).toBe("new");
  });

  it("escalate keeps the account on the shortlist and starts no research or spending", async () => {
    const { id } = await firstOrg();
    await review(id, "escalated");
    expect(await stateOf(id)).toBe("escalated");
    expect(await count("shortlist")).toBe(1);
    expect(await count("researchRuns")).toBe(0);
    expect(await t.run((ctx) => ctx.db.query("aiUsageEvents").collect())).toHaveLength(0);
  });

  it("dismiss removes it from the shortlist, keeps every decision, and excludes it from later batches", async () => {
    const { id, batchId } = await firstOrg();
    await review(id, "saved", { batchId });
    await review(id, "dismissed", {
      reasonCode: "poor_timing",
      note: "Revisit next year",
      batchId,
    });
    expect(await count("shortlist")).toBe(0);
    expect(await count("accountReviews")).toBe(2);
    expect(await stateOf(id)).toBe("dismissed");
    const org = (await t.run((ctx) => ctx.db.get(id))) as Doc<"organizations">;
    expect(org.rosterStatus).toBe("active"); // nothing deleted
    const next = await run();
    const items = await itemsOf(next.batchId);
    expect(items.some((i) => i.organizationId === id)).toBe(false);
    const history = await admin().query(api.discovery.history, {
      workspaceId: ws,
      organizationId: id,
    });
    expect(history.map((h) => h.decision)).toEqual(["dismissed", "saved"]);
    expect(history[0]).toMatchObject({ reasonCode: "poor_timing", note: "Revisit next year" });
  });

  it("a dismissed account can only be reopened (or explicitly starred); reopening returns it to New", async () => {
    const { id } = await firstOrg();
    await review(id, "dismissed");
    await expect(review(id, "escalated")).rejects.toThrow();
    await review(id, "reopened");
    expect(await stateOf(id)).toBe("new");
    await review(id, "dismissed");
    const starred = await admin().mutation(api.workspaceViews.toggleShortlist, {
      workspaceId: ws,
      organizationId: id,
    });
    expect(starred.shortlisted).toBe(true);
    expect(await stateOf(id)).toBe("saved");
    expect(await count("accountReviews")).toBe(4);
  });

  it("repeating a decision is idempotent: no duplicate history or shortlist rows", async () => {
    const { id } = await firstOrg();
    await review(id, "saved");
    await review(id, "saved");
    await Promise.all([review(id, "saved"), review(id, "saved")]);
    expect(await count("accountReviews")).toBe(1);
    expect(await count("shortlist")).toBe(1);
  });

  it("legacy shortlist rows count as Saved, can be escalated, and are never duplicated", async () => {
    const org = (await t.run((ctx) =>
      ctx.db.query("organizations").first(),
    )) as Doc<"organizations">;
    await t.run((ctx) =>
      ctx.db.insert("shortlist", {
        workspaceId: ws,
        organizationId: org._id,
        addedBy: "legacy",
        addedAt: 1,
      }),
    );
    expect(await stateOf(org._id)).toBe("saved");
    const rows = await admin().query(api.workspaceViews.shortlistList, { workspaceId: ws });
    expect(rows).toHaveLength(1);
    await review(org._id, "escalated");
    expect(await count("shortlist")).toBe(1);
    expect(await stateOf(org._id)).toBe("escalated");
    // The legacy row also keeps the account out of new-account exploration.
    const batch = await run();
    expect((await itemsOf(batch.batchId)).some((i) => i.organizationId === org._id)).toBe(false);
  });

  it("review decisions never change qualification", async () => {
    const { id } = await firstOrg();
    const list = () =>
      admin().query(api.organizations.list, { workspaceId: ws, status: "active", limit: 50 });
    const before = (await list()).items.find((i) => i._id === id)?.q;
    await review(id, "dismissed");
    await review(id, "reopened");
    await review(id, "escalated");
    expect((await list()).items.find((i) => i._id === id)?.q).toEqual(before);
  });

  it("decisions persist across a CMS snapshot activation under the same stable identity", async () => {
    const { id } = await firstOrg();
    await review(id, "dismissed");
    const org = (await t.run((ctx) => ctx.db.get(id))) as Doc<"organizations">;
    const renamed = mutateFixture((header, rows) => {
      const row = rows.find((r) => r[colIndex(header, "aco_id")] === org.externalId);
      if (row) row[colIndex(header, "aco_name")] = "Renamed Test ACO";
    });
    stubFetch(async () => okBytes(renamed));
    await runImport(t, ws, renamed);
    const after = (await t.run((ctx) => ctx.db.get(id))) as Doc<"organizations">;
    expect(after.name).toBe("Renamed Test ACO");
    expect(await stateOf(id)).toBe("dismissed");
    expect(await count("accountReviews")).toBe(1);
  });

  it("the historical selection snapshot is not rewritten by later decisions", async () => {
    const { id, batchId } = await firstOrg();
    const before = (await itemsOf(batchId)).find((i) => i.organizationId === id)?.snapshot;
    await review(id, "saved");
    const rows = (await admin().query(api.discovery.batchDetail, { workspaceId: ws, batchId }))
      .rows;
    const row = rows.find((r) => r.key === String(id));
    expect(row?.item?.snapshot).toEqual(before);
    expect(row?.review.state).toBe("saved"); // current state is reported separately
  });
});

describe("authorization", () => {
  it("rejects non-members, reviewers without analyst rights, and cross-workspace identifiers", async () => {
    const a = await run();
    const items = await itemsOf(a.batchId);
    const id = items[0]?.organizationId as Id<"organizations">;
    const stranger = asUser(t, "stranger");
    await expect(
      stranger.mutation(api.discovery.run, { workspaceId: ws, strategy: OPEN, requestKey: rk() }),
    ).rejects.toThrow();
    await expect(stranger.query(api.discovery.inbox, { workspaceId: ws })).rejects.toThrow();
    await expect(
      stranger.mutation(api.discovery.review, {
        workspaceId: ws,
        organizationId: id,
        decision: "saved",
      }),
    ).rejects.toThrow();
    const viewer = asUser(t, "viewer1");
    await expect(
      viewer.mutation(api.discovery.run, { workspaceId: ws, strategy: OPEN, requestKey: rk() }),
    ).rejects.toThrow();
    await expect(
      viewer.mutation(api.discovery.review, {
        workspaceId: ws,
        organizationId: id,
        decision: "saved",
      }),
    ).rejects.toThrow();
    await expect(viewer.query(api.discovery.inbox, { workspaceId: ws })).resolves.toBeDefined();

    const ws2 = await seedWorkspace(t, "Other");
    await seedMember(t, ws2, "admin1", ["admin", "analyst"]);
    await expect(
      admin().mutation(api.discovery.review, {
        workspaceId: ws2,
        organizationId: id,
        decision: "saved",
      }),
    ).rejects.toThrow();
    await expect(
      admin().query(api.discovery.batchDetail, { workspaceId: ws2, batchId: a.batchId }),
    ).rejects.toThrow();
    await expect(
      admin().mutation(api.discovery.review, {
        workspaceId: ws,
        organizationId: id,
        decision: "saved",
        batchId: await otherBatch(ws2),
      }),
    ).rejects.toThrow();
    expect(await count("accountReviews")).toBe(0);
  });

  async function otherBatch(ws2: Id<"workspaces">): Promise<Id<"discoveryBatches">> {
    return t.run((ctx) =>
      ctx.db.insert("discoveryBatches", {
        workspaceId: ws2,
        createdBy: "x",
        createdAt: 1,
        requestKey: "request-key-other-ws",
        selectionKey: "k",
        strategyVersion: "v",
        strategy: { ...OPEN, track: "any" },
        policyVersion: "p",
        snapshotIds: [],
        requested: 1,
        resultCount: 0,
        allocation: { exploration: 1, followUp: 0 },
        filled: { exploration: 0, followUp: 0 },
        redistributed: 0,
        eligible: { exploration: 0, followUp: 0 },
        matchingStrategy: 0,
        notes: [],
      }),
    );
  }

  it("rejects an invalid strategy and a bad request key", async () => {
    await expect(run({ ...OPEN, batchSize: 99 })).rejects.toThrow();
    await expect(run(OPEN, "short")).rejects.toThrow();
  });
});

describe("research history beyond the newest 60 workspace-wide runs", () => {
  const completedResult = {
    summary: "s",
    findings: [],
    opportunities: [],
    unknowns: [],
    rejected: { count: 0, reasons: [] },
  };
  async function seedRuns() {
    const orgs = await t.run((ctx) => ctx.db.query("organizations").take(2));
    const [a, b] = orgs as [Doc<"organizations">, Doc<"organizations">];
    await t.run(async (ctx) => {
      const base = {
        workspaceId: ws,
        mode: "live" as const,
        model: "m",
        createdBy: "x",
        reservedMicros: 0,
        costMicros: 0,
      };
      await ctx.db.insert("researchRuns", {
        ...base,
        organizationId: a._id,
        externalId: a.externalId,
        status: "completed",
        startedAt: 1_000,
        completedAt: 2_000,
        result: completedResult,
      });
      // 70 later attempts on another organization push A's run out of any newest-60 window.
      for (let i = 0; i < 70; i++) {
        await ctx.db.insert("researchRuns", {
          ...base,
          organizationId: b._id,
          externalId: b.externalId,
          status: "failed",
          startedAt: 10_000 + i,
          completedAt: 10_000 + i,
          error: "x",
        });
      }
    });
    return { a, b };
  }

  it("keeps an organization's latest completed research after the backfill, however many runs follow", async () => {
    const { a } = await seedRuns();
    let page = await t.mutation(internal.research.backfillSummaries, { workspaceId: ws });
    while (!page.isDone) {
      page = await t.mutation(internal.research.backfillSummaries, {
        workspaceId: ws,
        cursor: page.cursor,
      });
    }
    const list = await admin().query(api.organizations.list, {
      workspaceId: ws,
      status: "active",
      limit: 50,
    });
    expect(list.items.find((i) => i._id === a._id)?.research).not.toBeNull();
    const detail = await admin().query(api.organizations.get, {
      workspaceId: ws,
      organizationId: a._id,
    });
    expect(detail.qualification.dimensions.length).toBeGreaterThan(0);
    const overview = await admin().query(api.workspaceViews.overview, { workspaceId: ws });
    expect(overview.researched).toBe(1);
  });

  it("summaries are maintained by new runs: a later failure does not refresh or erase the last success", async () => {
    const [a] = (await t.run((ctx) => ctx.db.query("organizations").take(1))) as [
      Doc<"organizations">,
    ];
    const mk = (status: "running", startedAt: number) =>
      t.run((ctx) =>
        ctx.db.insert("researchRuns", {
          workspaceId: ws,
          organizationId: a._id,
          externalId: a.externalId,
          status,
          mode: "live",
          model: "m",
          createdBy: "x",
          reservedMicros: 0,
          costMicros: 0,
          startedAt,
        }),
      );
    const done = await mk("running", 1_000);
    await t.mutation(internal.research.finalizeRun, {
      runId: done,
      status: "completed",
      result: completedResult,
      costMicros: 0,
    });
    vi.setSystemTime(Date.now() + 60 * 24 * 3600 * 1000); // 60 days later
    const failed = await mk("running", Date.now());
    await t.mutation(internal.research.finalizeRun, {
      runId: failed,
      status: "failed",
      error: "boom",
      costMicros: 0,
    });
    const summary = (
      await t.run((ctx) => ctx.db.query("researchSummaries").collect())
    )[0] as Doc<"researchSummaries">;
    expect(summary.completedRunId).toBe(done);
    expect(summary.attemptRunId).toBe(failed);
    expect(summary.attemptStatus).toBe("failed");
    const inbox = await admin().mutation(api.discovery.review, {
      workspaceId: ws,
      organizationId: a._id,
      decision: "saved",
    });
    expect(inbox.state).toBe("saved");
    const row = (await admin().query(api.discovery.inbox, { workspaceId: ws })).rows.find(
      (r) => r.key === String(a._id),
    );
    expect(row?.current.freshness.kind).toBe("review_due");
    expect(row?.current.freshness.lastAttemptNote).toBe("failed");
  });
});

describe("research handoff protections", () => {
  it("refuses to buy recent research twice and respects the exhausted run cap", async () => {
    const [a] = (await t.run((ctx) => ctx.db.query("organizations").take(1))) as [
      Doc<"organizations">,
    ];
    await t.run(async (ctx) => {
      const runId = await ctx.db.insert("researchRuns", {
        workspaceId: ws,
        organizationId: a._id,
        externalId: a.externalId,
        status: "completed",
        mode: "live",
        model: "m",
        createdBy: "x",
        reservedMicros: 0,
        costMicros: 0,
        startedAt: Date.now() - 1000,
        completedAt: Date.now() - 500,
        result: {
          summary: "s",
          findings: [],
          opportunities: [],
          unknowns: [],
          rejected: { count: 0, reasons: [] },
        },
      });
      await ctx.db.insert("researchSummaries", {
        workspaceId: ws,
        organizationId: a._id,
        externalId: a.externalId,
        completedRunId: runId,
        completedAt: Date.now() - 500,
        attemptRunId: runId,
        attemptAt: Date.now() - 1000,
        attemptStatus: "completed",
      });
    });
    const refused = await admin().mutation(api.research.startResearch, {
      workspaceId: ws,
      organizationId: a._id,
    });
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).toMatch(/researched within the last 30 days/);
    // Cap exhausted: even an explicit refresh is refused, and nothing is reserved.
    await t.run((ctx) =>
      ctx.db.insert("aiBudget", {
        workspaceId: ws,
        limitMicros: 5_000_000,
        spentMicros: 367_730,
        reservedMicros: 0,
        realRunsStarted: 3,
        realRunsLimit: 3,
        updatedAt: 0,
      }),
    );
    const capped = await admin().mutation(api.research.startResearch, {
      workspaceId: ws,
      organizationId: a._id,
      refresh: true,
    });
    expect(capped).toMatchObject({ ok: false, code: "run_allowance_exhausted" });
    const budget = (await t.run((ctx) => ctx.db.query("aiBudget").first())) as Doc<"aiBudget">;
    expect(budget.reservedMicros).toBe(0);
    expect(budget.realRunsStarted).toBe(3);
  });
});
