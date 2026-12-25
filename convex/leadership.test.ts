/// <reference types="vite/client" />

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AVERY_EMAIL, EVIL_EMAIL, PHONE_DASH, PHONE_PAREN } from "../tests/contactSamples";
import { asUser, newTest, seedMember, seedWorkspace, type T } from "../tests/convexSupport";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

// Captured before fake timers are installed: the in-flight probe needs real wall-clock overlap.
const realSetTimeout = globalThis.setTimeout;
const SYN = "SYN-ACO-001";
const SYN_SITE = "https://www.demo-aco.example/leadership";
const REAL_SITE = "https://www.real-aco.example/reporting";
const SYN_PAGE = `<html><body><h1>Leadership</h1>
  <p>Avery Testwell, ACO Executive of the Synthetic Demo ACO. Reach ${AVERY_EMAIL} or ${PHONE_PAREN}.</p>
  <p>Morgan Placeholder, Medical Director, Synthetic Demo ACO.</p></body></html>`;
const REAL_PAGE = `<html><body><p>Jane Roe, Medical Director of Real Test ACO, leads clinical quality.</p></body></html>`;

let t: T;
let workspaceId: Id<"workspaces">;
let sixtyfour: (call: { url: string; method: string; headers: Record<string, string> }) => Response;
let sixtyfourCalls: { url: string; method: string; headers: Record<string, string> }[];
let pageDelayMs = 0;
let inFlight = 0;
let maxInFlight = 0;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const goodJob = (over: Record<string, unknown> = {}) =>
  json({
    job_id: "job_ok",
    status: "succeeded",
    charge_credits: 0.3,
    result: {
      leads: [
        {
          full_name: "Jane Roe",
          title: "Medical Director",
          organization: "Real Test ACO",
          profile_url: "https://www.linkedin.com/in/synthetic-jane-roe",
          source_urls: [REAL_SITE, "https://www.linkedin.com/in/synthetic-jane-roe"],
        },
      ],
    },
    ...over,
  });

beforeEach(async () => {
  vi.useFakeTimers();
  process.env.SIXTYFOUR_API_KEY = "test-key-not-real";
  sixtyfourCalls = [];
  sixtyfour = () => goodJob();
  inFlight = 0;
  maxInFlight = 0;
  pageDelayMs = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: { method?: string; headers?: Record<string, string> }) => {
      const url = String(input);
      if (url.includes("api.sixtyfour.ai")) {
        const call = { url, method: init?.method ?? "GET", headers: init?.headers ?? {} };
        sixtyfourCalls.push(call);
        return sixtyfour(call);
      }
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        if (pageDelayMs > 0) await new Promise((r) => realSetTimeout(r, pageDelayMs));
        const html = url.startsWith(SYN_SITE)
          ? SYN_PAGE
          : url.startsWith(REAL_SITE)
            ? REAL_PAGE
            : "";
        return new Response(html, { status: html ? 200 : 404 });
      } finally {
        inFlight--;
      }
    }),
  );
  t = newTest();
  workspaceId = await seedWorkspace(t);
  await seedMember(t, workspaceId, "admin1", ["admin"]);
  await seedMember(t, workspaceId, "analyst1", ["analyst"]);
  await seedMember(t, workspaceId, "reviewer1", ["reviewer"]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.SIXTYFOUR_API_KEY;
});

async function seedOrg(
  externalId: string,
  site: string,
  ws: Id<"workspaces"> = workspaceId,
): Promise<Id<"organizations">> {
  return t.run(async (ctx) => {
    const snapshotId = await ctx.db.insert("sourceSnapshots", {
      workspaceId: ws,
      datasetKey: "mssp_roster",
      status: "active",
      expectedSha256: "a".repeat(64),
      provenance: { kind: "sanitized_fixture", originalSha256: "b".repeat(64), derivation: "test" },
      sourceUrl: "https://example.test",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      parserVersion: "test",
      baseSnapshotId: null,
      operationKey: `op-${externalId}-${ws}`,
      createdBy: "u",
      createdAt: 1,
    } as never);
    const existing = await ctx.db
      .query("datasetState")
      .withIndex("by_workspace_dataset", (q) =>
        q.eq("workspaceId", ws).eq("datasetKey", "mssp_roster"),
      )
      .unique();
    if (!existing) {
      await ctx.db.insert("datasetState", {
        workspaceId: ws,
        datasetKey: "mssp_roster",
        activeSnapshotId: snapshotId,
        version: 1,
        updatedAt: 1,
      });
    }
    const state = await ctx.db
      .query("datasetState")
      .withIndex("by_workspace_dataset", (q) =>
        q.eq("workspaceId", ws).eq("datasetKey", "mssp_roster"),
      )
      .unique();
    await ctx.db.insert("sourceRecords", {
      workspaceId: ws,
      snapshotId: state?.activeSnapshotId as Id<"sourceSnapshots">,
      rowKey: externalId,
      rowNumber: 1,
      rowHash: "h",
      cells: [{ column: "aco_public_reporting_website", cell: { state: "present", value: site } }],
    });
    return ctx.db.insert("organizations", {
      workspaceId: ws,
      namespace: "mssp",
      externalId,
      name: externalId === SYN ? "Synthetic Demo ACO" : `Real Test ACO ${externalId}`,
      nameHistory: [],
      rosterStatus: "active",
      lastRosterSnapshotId: state?.activeSnapshotId as Id<"sourceSnapshots">,
      states: [],
      track: "unknown",
      basicLevel: null,
      agreementPeriodNum: null,
      aip: null,
      pss: null,
      createdAt: 1,
      updatedAt: 1,
    });
  });
}

const setBudget = (limitTenths: number, ws: Id<"workspaces"> = workspaceId) =>
  t.mutation(internal.leadership.setBudgetLimit, { workspaceId: ws, limitTenths });
const analyst = () => asUser(t, "analyst1");
const start = (orgs: Id<"organizations">[], requestKey: string, refresh = false, as = analyst()) =>
  as.mutation(api.leadership.startDiscovery, {
    workspaceId,
    organizationIds: orgs,
    requestKey,
    ...(refresh ? { refresh } : {}),
  });

async function settleRuns(
  ws: Id<"workspaces"> = workspaceId,
  rounds = 300,
  stepMs = 1_000,
): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await t.finishInProgressScheduledFunctions();
    const runs = await t.run((ctx) =>
      ctx.db
        .query("leadershipRuns")
        .withIndex("by_workspace_time", (q) => q.eq("workspaceId", ws))
        .collect(),
    );
    if (runs.length > 0 && runs.every((r) => !["queued", "running"].includes(r.status))) return;
    await vi.advanceTimersByTimeAsync(stepMs);
  }
  const left = await runs(ws);
  throw new Error(
    `runs did not settle: ${left.map((r) => r.status).join(",")} maxInFlight=${maxInFlight}`,
  );
}
const runs = (ws: Id<"workspaces"> = workspaceId) =>
  t.run((ctx) =>
    ctx.db
      .query("leadershipRuns")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", ws))
      .collect(),
  );
const people = (orgId: Id<"organizations">) =>
  asUser(t, "reviewer1").query(api.leadership.listPeople, { workspaceId, organizationId: orgId });
const byName = (list: Awaited<ReturnType<typeof people>>, name: string) => {
  const p = list.find((x) => x.displayName === name);
  if (!p) throw new Error(`no ${name}`);
  return p;
};
const KEY = (n: string) => `request-key-${n}-padding`;

describe("discovery with the fixture provider (production orchestration, synthetic ACO)", () => {
  it("runs end to end: verified first-party leaders, provider-only candidate, nothing charged", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    const res = await start([org], KEY("a"));
    expect(res).toMatchObject({ ok: true, replayed: false });
    await settleRuns();
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "completed",
      provider: "fixture",
      creditTenths: 0,
      reservedTenths: 0,
    });
    expect(run?.counts).toEqual({ leads: 3, accepted: 3, rejected: 0 });
    const list = await people(org);
    expect(byName(list, "Avery Testwell")).toMatchObject({
      eligibility: "verified_leadership",
      origin: "synthetic",
    });
    expect(byName(list, "Morgan Placeholder").eligibility).toBe("verified_leadership");
    const devon = byName(list, "Devon Samplerton");
    expect(devon.eligibility).toBe("candidate");
    expect(devon.claims.every((c) => c.verification === "not_checked")).toBe(true);
    // contact data on the fetched page never reaches storage
    expect(JSON.stringify(list)).not.toMatch(/avery@|555/);
  });

  it("is idempotent: a replayed key returns the same runs; fresh results are reused; refresh re-verifies without duplicating people", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    const first = await start([org], KEY("a"));
    await settleRuns();
    const replay = await start([org], KEY("a"));
    expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(replay.ok && replay.runs).toEqual(
      first.ok && first.runs.map((r) => ({ ...r, status: "completed" })),
    );
    expect(await runs()).toHaveLength(1);
    const reuse = await start([org], KEY("b"));
    expect(reuse.ok && reuse.runs[0]?.status).toBe("skipped_fresh");
    const before = (await people(org)).length;
    const refreshed = await start([org], KEY("c"), true);
    expect(refreshed.ok && refreshed.runs[0]?.status).toBe("queued");
    await settleRuns();
    expect((await people(org)).length).toBe(before);
    const claims = await t.run((ctx) => ctx.db.query("evidenceClaims").collect());
    expect(new Set(claims.map((c) => `${c.affiliationId}|${c.claimType}|${c.url}`)).size).toBe(
      claims.length,
    );
  });

  it("refuses a second batch while one is active", async () => {
    const a = await seedOrg(SYN, SYN_SITE);
    const b = await seedOrg("SYN-ACO-002", SYN_SITE);
    await start([a], KEY("a"));
    expect(await start([b], KEY("b"))).toMatchObject({ ok: false, code: "discovery_in_progress" });
    await settleRuns();
    expect(await start([b], KEY("c"))).toMatchObject({ ok: true });
  });

  it("bounds provider-side concurrency at two across overlapping workspace batches", async () => {
    pageDelayMs = 150;
    const ws2 = await seedWorkspace(t, "second");
    await seedMember(t, ws2, "analyst2", ["analyst"]);
    const orgs1 = [await seedOrg("SYN-ACO-001", SYN_SITE), await seedOrg("SYN-ACO-002", SYN_SITE)];
    const orgs2 = [
      await seedOrg("SYN-ACO-001", SYN_SITE, ws2),
      await seedOrg("SYN-ACO-002", SYN_SITE, ws2),
    ];
    await start(orgs1, KEY("w1"));
    const other = await asUser(t, "analyst2").mutation(api.leadership.startDiscovery, {
      workspaceId: ws2,
      organizationIds: orgs2,
      requestKey: KEY("w2"),
    });
    expect(other).toMatchObject({ ok: true });
    await settleRuns(workspaceId, 60, 3_000);
    await settleRuns(ws2, 60, 3_000);
    expect((await runs()).every((r) => r.status === "completed")).toBe(true);
    expect((await runs(ws2)).every((r) => r.status === "completed")).toBe(true);
    expect(maxInFlight).toBe(2);
    expect(maxInFlight).toBeLessThanOrEqual(2);
  });
});

describe("authorization and workspace boundaries", () => {
  it("only admin and analyst can start; reviewers and strangers cannot; foreign organizations are NOT_FOUND", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await expect(start([org], KEY("a"), false, asUser(t, "reviewer1"))).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(start([org], KEY("a"), false, asUser(t, "stranger"))).rejects.toThrow(/NOT_FOUND/);
    const ws2 = await seedWorkspace(t, "other");
    const foreign = await seedOrg("SYN-ACO-009", SYN_SITE, ws2);
    await expect(start([foreign], KEY("b"))).rejects.toThrow(/NOT_FOUND/);
    await expect(start([], KEY("c"))).rejects.toThrow(/INVALID_INPUT/);
    await expect(start([org], "short")).rejects.toThrow(/INVALID_INPUT/);
    const many: Id<"organizations">[] = [];
    for (let i = 0; i < 11; i++)
      many.push(await seedOrg(`SYN-ACO-1${String(i).padStart(2, "0")}`, SYN_SITE));
    await expect(start(many, KEY("d"))).rejects.toThrow(/INVALID_INPUT/);
    expect(await runs()).toHaveLength(0);
  });

  it("reads are workspace-scoped", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await expect(
      asUser(t, "stranger").query(api.leadership.listPeople, { workspaceId, organizationId: org }),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      asUser(t, "stranger").query(api.leadership.listRuns, { workspaceId }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("live Sixtyfour path: credits, ambiguity and halting", () => {
  it("live calls are disabled without a budget: nothing is called or reserved", async () => {
    const org = await seedOrg("A9999", REAL_SITE);
    const res = await start([org], KEY("a"));
    expect(res.ok && res.runs[0]?.status).toBe("skipped_budget");
    expect(res.ok && res.runs[0]?.errorCode).toBe("live_disabled"); // the UI explains why nothing ran
    expect((await runs())[0]?.errorCode).toBe("live_disabled");
    expect(sixtyfourCalls).toHaveLength(0);
  });

  it("reserves atomically, settles at the reported charge, records provider people, never trusts provider text", async () => {
    await setBudget(100);
    const org = await seedOrg("A9999", REAL_SITE);
    await start([org], KEY("a"));
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 5,
      spentTenths: 0,
    });
    await settleRuns();
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 3,
    });
    expect((await runs())[0]).toMatchObject({
      status: "completed",
      provider: "sixtyfour_company_intelligence",
      creditTenths: 3,
    });
    expect(sixtyfourCalls).toHaveLength(1);
    expect(sixtyfourCalls[0]?.headers["idempotency-key"]).toContain(KEY("a"));
    const jane = byName(await people(org), "Jane Roe");
    expect(jane).toMatchObject({ origin: "provider", eligibility: "verified_leadership" });
    const linkedin = jane.claims.find((c) => c.sourceKind === "provider");
    expect(linkedin).toMatchObject({ verification: "not_checked" });
  });

  it("an ambiguous failure (500) is charged at the full reservation; a refusal (402) is not assumed free", async () => {
    await setBudget(100);
    const org = await seedOrg("A9999", REAL_SITE);
    sixtyfour = () => json({}, 500);
    await start([org], KEY("a"));
    await settleRuns();
    expect((await runs())[0]).toMatchObject({
      status: "failed",
      errorCode: "unavailable",
      creditTenths: 5,
    });
    expect(sixtyfourCalls).toHaveLength(1); // no automatic retry
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 5,
    });
    sixtyfour = () => json({}, 402);
    await start([org], KEY("b"), true);
    await settleRuns();
    const latest = (await runs()).sort((a, b) => b._creationTime - a._creationTime)[0];
    expect(latest).toMatchObject({ errorCode: "insufficient_credits", creditTenths: 5 });
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 10,
    });
  });

  it("a poll timeout after acceptance is partial, keeps the job id and is charged at the reservation", async () => {
    // The adapter's timeout path is covered in tests/sixtyfour-adapter.test.ts (injected clock); here the
    // settlement of that outcome is exercised through the same internal mutation the action calls.
    await setBudget(100);
    const org = await seedOrg("A9999", REAL_SITE);
    await start([org], KEY("a"));
    const [run] = await runs();
    await t.run((ctx) =>
      ctx.db.patch((run as { _id: Id<"leadershipRuns"> })._id, { status: "running" }),
    );
    await t.mutation(internal.leadership.failRun, {
      runId: (run as { _id: Id<"leadershipRuns"> })._id,
      code: "timed_out",
      billing: { kind: "unknown" },
      jobId: "job_slow",
    });
    expect((await runs())[0]).toMatchObject({
      status: "partial",
      errorCode: "timed_out",
      providerJobId: "job_slow",
      creditTenths: 5,
    });
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 5,
    });
  });

  it("an authentication failure halts the rest of the batch without calling the provider again; reservations are released", async () => {
    await setBudget(100);
    const orgs = [
      await seedOrg("A1001", REAL_SITE),
      await seedOrg("A1002", REAL_SITE),
      await seedOrg("A1003", REAL_SITE),
    ];
    sixtyfour = () => json({}, 401);
    await start(orgs, KEY("a"));
    await settleRuns();
    const rows = await runs();
    expect(rows.filter((r) => r.errorCode === "auth")).toHaveLength(2);
    expect(rows.filter((r) => r.errorCode === "batch_halted")).toHaveLength(1);
    expect(sixtyfourCalls.filter((c) => c.method === "POST")).toHaveLength(2);
    // Refused calls are not assumed free: the two attempted runs are charged at the reservation; the
    // skipped third run never called the provider and is released at no cost.
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 10,
    });
    expect(rows.find((r) => r.errorCode === "batch_halted")?.creditTenths).toBe(0);
  });

  it("a charge far above the reservation is booked as reported, halts the batch and exhausts the budget safely", async () => {
    await setBudget(25);
    const orgs = [
      await seedOrg("A1001", REAL_SITE),
      await seedOrg("A1002", REAL_SITE),
      await seedOrg("A1003", REAL_SITE),
    ];
    sixtyfour = () => goodJob({ charge_credits: 1.2 });
    await start(orgs, KEY("a"));
    await settleRuns();
    const rows = await runs();
    expect(
      rows.filter((r) => r.errorCode === "unexpected_charge").map((r) => r.creditTenths),
    ).toEqual([12, 12]);
    expect(rows.filter((r) => r.errorCode === "batch_halted")).toHaveLength(1);
    expect(sixtyfourCalls.filter((c) => c.method === "POST")).toHaveLength(2);
    // spent exceeds the limit (the money really was charged); reserved returns to zero, never negative
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 24,
    });
    expect(await people(orgs[0] as Id<"organizations">)).toHaveLength(0);
    sixtyfour = () => goodJob();
    const next = await start([orgs[2] as Id<"organizations">], KEY("b"));
    expect(next.ok && next.runs[0]?.status).toBe("skipped_budget"); // 24 + 5 > 25
    expect(sixtyfourCalls.filter((c) => c.method === "POST")).toHaveLength(2);
  });

  it("a charge above the tier price stops the batch, is charged as reported and records no people", async () => {
    await setBudget(100);
    const org = await seedOrg("A9999", REAL_SITE);
    sixtyfour = () => goodJob({ charge_credits: 0.5 });
    await start([org], KEY("a"));
    await settleRuns();
    expect((await runs())[0]).toMatchObject({
      status: "failed",
      errorCode: "unexpected_charge",
      creditTenths: 5,
    });
    expect(await people(org)).toHaveLength(0);
  });

  it("reserves only what the limit covers: later organizations are skipped_budget", async () => {
    await setBudget(7);
    const orgs = [await seedOrg("A1001", REAL_SITE), await seedOrg("A1002", REAL_SITE)];
    const res = await start(orgs, KEY("a"));
    expect(res.ok && res.runs.map((r) => r.status)).toEqual(["queued", "skipped_budget"]);
    await settleRuns();
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 3,
    });
  });

  it("the batch-complete safety net settles unfinished runs conservatively", async () => {
    await setBudget(100);
    const org = await seedOrg("A9999", REAL_SITE);
    const ids = await t.run(async (ctx) => {
      const base = {
        workspaceId,
        organizationId: org,
        batchKey: "b",
        provider: "sixtyfour_company_intelligence" as const,
        creditTenths: 0,
        reservedTenths: 5,
        startedBy: "u",
        startedAt: 1,
      };
      const running = await ctx.db.insert("leadershipRuns", {
        ...base,
        requestKey: "r1",
        status: "running",
      });
      const queued = await ctx.db.insert("leadershipRuns", {
        ...base,
        requestKey: "r2",
        status: "queued",
      });
      const b = await ctx.db.query("providerBudgets").first();
      if (b) await ctx.db.patch(b._id, { reservedTenths: 10 });
      return [running, queued];
    });
    await t.mutation(internal.leadership.onBatchComplete, {
      workflowId: "w",
      result: null,
      context: { runIds: ids },
    });
    const [r1, r2] = await t.run((ctx) => Promise.all(ids.map((id) => ctx.db.get(id))));
    expect(r1).toMatchObject({
      status: "failed",
      creditTenths: 5,
      errorCode: "workflow_ended_unexpectedly",
    });
    expect(r2).toMatchObject({
      status: "failed",
      creditTenths: 0,
      errorCode: "workflow_ended_before_start",
    });
    expect(await t.run((ctx) => ctx.db.query("providerBudgets").first())).toMatchObject({
      reservedTenths: 0,
      spentTenths: 5,
    });
  });

  it("a run starts at most once: a second markRunning gets nothing", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    const id = await t.run((ctx) =>
      ctx.db.insert("leadershipRuns", {
        workspaceId,
        organizationId: org,
        batchKey: "b",
        requestKey: "r",
        provider: "fixture",
        status: "queued",
        reservedTenths: 0,
        creditTenths: 0,
        startedBy: "u",
        startedAt: 1,
      }),
    );
    expect(await t.mutation(internal.leadership.markRunning, { runId: id })).not.toBeNull();
    expect(await t.mutation(internal.leadership.markRunning, { runId: id })).toBeNull();
  });
});

describe("persistence boundary: isolation, sanitization, suppression, conflicts, freshness, review", () => {
  const runningRun = async (
    org: Id<"organizations">,
    provider: "fixture" | "sixtyfour_company_intelligence",
  ) =>
    t.run((ctx) =>
      ctx.db.insert("leadershipRuns", {
        workspaceId,
        organizationId: org,
        batchKey: "b",
        requestKey: `r-${provider}`,
        provider,
        status: "running",
        reservedTenths: 0,
        creditTenths: 0,
        startedBy: "u",
        startedAt: 1,
      }),
    );
  const record = (runId: Id<"leadershipRuns">, over: Record<string, unknown> = {}) =>
    t.mutation(internal.leadership.recordResult, {
      runId,
      jobId: "j",
      creditTenths: 0,
      rejectedLeads: 0,
      leads: [
        {
          name: "Jane Roe",
          title: "Medical Director",
          organization: "Real Test ACO",
          sourceUrls: [REAL_SITE],
        },
      ],
      claims: [
        {
          leadIndex: 0,
          claimType: "responsibility",
          url: REAL_SITE,
          excerpt: "Jane Roe is the Medical Director of Real Test ACO",
          verification: "verified",
          checkedAt: Date.now(),
        },
      ],
      ...over,
    } as never);

  it("synthetic people can never attach to a real ACO (isolation is enforced at write time)", async () => {
    const org = await seedOrg("A9999", REAL_SITE);
    const runId = await runningRun(org, "fixture");
    await record(runId);
    expect((await runs())[0]).toMatchObject({ status: "failed", errorCode: "isolation_violation" });
    expect(await t.run((ctx) => ctx.db.query("professionals").collect())).toHaveLength(0);
  });

  it("re-sanitizes provider text, drops non-https claims, and forces provider-only sources to not_checked", async () => {
    const org = await seedOrg("A9999", REAL_SITE);
    const runId = await runningRun(org, "sixtyfour_company_intelligence");
    await record(runId, {
      leads: [
        {
          name: `Jane Roe ${EVIL_EMAIL}`,
          title: `Medical Director ${PHONE_PAREN}`,
          sourceUrls: [],
        },
      ],
      claims: [
        {
          leadIndex: 0,
          claimType: "role",
          url: "https://www.linkedin.com/in/synthetic-jane-roe",
          excerpt: "x",
          verification: "verified",
          checkedAt: 1,
        },
        {
          leadIndex: 0,
          claimType: "role",
          url: "http://insecure.example/x",
          excerpt: "x",
          verification: "verified",
          checkedAt: 1,
        },
        {
          leadIndex: 0,
          claimType: "role",
          url: REAL_SITE,
          excerpt: `mail ${EVIL_EMAIL} phone ${PHONE_DASH}`,
          verification: "reviewer_confirmed",
          checkedAt: 1,
        },
      ],
    });
    const list = await people(org);
    expect(list).toHaveLength(1);
    expect(list[0]?.displayName).toBe("Jane Roe");
    expect(list[0]?.title).toBe("Medical Director");
    expect(list[0]?.claims).toHaveLength(2);
    expect(list[0]?.claims.map((c) => c.verification).sort()).toEqual([
      "not_checked",
      "not_checked",
    ]);
    expect(JSON.stringify(list)).not.toMatch(/evil\.example|555/);
  });

  it("suppression hides the person, survives re-discovery, and is admin only", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await start([org], KEY("a"));
    await settleRuns();
    const avery = byName(await people(org), "Avery Testwell");
    await expect(
      asUser(t, "analyst1").mutation(api.leadership.suppressProfessional, {
        workspaceId,
        professionalId: avery.professionalId,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await asUser(t, "admin1").mutation(api.leadership.suppressProfessional, {
      workspaceId,
      professionalId: avery.professionalId,
      reason: "request",
    });
    expect((await people(org)).some((p) => p.displayName === "Avery Testwell")).toBe(false);
    await start([org], KEY("b"), true);
    await settleRuns();
    expect((await people(org)).some((p) => p.displayName === "Avery Testwell")).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("professionals").collect())).toHaveLength(3);
    const run = (await runs()).sort((a, b) => b._creationTime - a._creationTime)[0];
    expect(run?.counts?.rejected).toBe(1);
  });

  it("a profile-key match with an incompatible name never silently becomes eligible; only a reviewer clears it", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await t.run((ctx) =>
      ctx.db.insert("professionals", {
        workspaceId,
        displayName: "Bob Smith",
        normalizedName: "bob smith",
        profileKey: "linkedin.com/in/synthetic-avery-testwell",
        kind: "external",
        origin: "synthetic",
        createdBy: "u",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await start([org], KEY("a"));
    await settleRuns();
    const avery = byName(await people(org), "Avery Testwell");
    expect(avery).toMatchObject({ identityConflict: true, eligibility: "candidate" });
    expect(avery.reasons).toEqual(["identity_conflict_unresolved"]);
    await expect(
      asUser(t, "analyst1").mutation(api.leadership.resolveIdentityConflict, {
        workspaceId,
        professionalId: avery.professionalId,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await asUser(t, "reviewer1").mutation(api.leadership.resolveIdentityConflict, {
      workspaceId,
      professionalId: avery.professionalId,
    });
    expect(byName(await people(org), "Avery Testwell")).toMatchObject({
      identityConflict: false,
      eligibility: "verified_leadership",
    });
    await start([org], KEY("b"), true);
    await settleRuns();
    expect(byName(await people(org), "Avery Testwell").identityConflict).toBe(false); // a re-run does not re-flag or clear anything by itself
  });

  it("stale claims make a person a candidate until re-verified", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await start([org], KEY("a"));
    await settleRuns();
    await t.run(async (ctx) => {
      for (const c of await ctx.db.query("evidenceClaims").collect())
        await ctx.db.patch(c._id, { checkedAt: Date.now() - 400 * 24 * 3600 * 1000 });
    });
    const stale = byName(await people(org), "Avery Testwell");
    expect(stale).toMatchObject({
      eligibility: "candidate",
      reasons: ["evidence_stale_reverification_required"],
    });
    await start([org], KEY("b"), true);
    await settleRuns();
    expect(byName(await people(org), "Avery Testwell").eligibility).toBe("verified_leadership");
  });

  it("reviewer confirmation: role-gated, needs an https URL, and a LinkedIn-only person is promoted only by an explicit first-party attestation", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await start([org], KEY("a"));
    await settleRuns();
    const devon = byName(await people(org), "Devon Samplerton");
    const claimId = devon.claims[0]?.claimId as Id<"evidenceClaims">;
    const confirm = (
      as: ReturnType<typeof asUser>,
      sourceUrl: string,
      asResponsibility?: boolean,
      rationale = "Page lists this person with the stated title.",
    ) =>
      as.mutation(api.leadership.confirmClaim, {
        workspaceId,
        claimId,
        sourceUrl,
        rationale,
        ...(asResponsibility ? { asResponsibility } : {}),
      });
    await expect(confirm(analyst(), SYN_SITE)).rejects.toThrow(/FORBIDDEN/);
    await expect(confirm(asUser(t, "reviewer1"), "http://insecure.example")).rejects.toThrow(
      /INVALID_INPUT/,
    );
    await expect(confirm(asUser(t, "reviewer1"), SYN_SITE, true, "too short")).rejects.toThrow(
      /INVALID_INPUT/,
    );
    await expect(
      confirm(asUser(t, "reviewer1"), "https://news.example.org/story", true),
    ).rejects.toThrow(/first-party or official/);
    await expect(
      confirm(
        asUser(t, "reviewer1"),
        "https://www.linkedin.com/in/synthetic-devon-samplerton",
        true,
      ),
    ).rejects.toThrow(/first-party or official/);
    expect(byName(await people(org), "Devon Samplerton").claims[0]?.verification).toBe(
      "not_checked",
    );
    await confirm(asUser(t, "reviewer1"), "https://www.linkedin.com/in/synthetic-devon-samplerton");
    const afterLinkedIn = byName(await people(org), "Devon Samplerton");
    expect(afterLinkedIn.eligibility).toBe("candidate"); // a confirmed profile alone is not an ACO role
    expect(afterLinkedIn.claims[0]).toMatchObject({ verification: "reviewer_confirmed" });
    expect(afterLinkedIn.claims[0]?.confirmedBy).toContain("reviewer1");
    // The reviewer's words are stored apart from source text and never overwrite the excerpt.
    expect(afterLinkedIn.claims[0]?.reviewerRationale).toBe(
      "Page lists this person with the stated title.",
    );
    expect(afterLinkedIn.claims[0]?.excerpt).not.toContain("Page lists this person");
    await confirm(asUser(t, "admin1"), SYN_SITE, true);
    // Pointing the claim at a different page drops the excerpt that was read from the old one.
    expect(byName(await people(org), "Devon Samplerton").claims[0]?.excerpt).toBe("");
    expect(byName(await people(org), "Devon Samplerton").eligibility).toBe("verified_leadership");
    await start([org], KEY("b"), true);
    await settleRuns();
    expect(
      byName(await people(org), "Devon Samplerton").claims.some(
        (c) => c.verification === "reviewer_confirmed",
      ),
    ).toBe(true); // a re-run never overwrites a human confirmation
  });

  it("reviewers can reject a person, which excludes them", async () => {
    const org = await seedOrg(SYN, SYN_SITE);
    await start([org], KEY("a"));
    await settleRuns();
    const morgan = byName(await people(org), "Morgan Placeholder");
    await expect(
      analyst().mutation(api.leadership.setReviewState, {
        workspaceId,
        affiliationId: morgan.affiliationId,
        state: "rejected",
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await asUser(t, "reviewer1").mutation(api.leadership.setReviewState, {
      workspaceId,
      affiliationId: morgan.affiliationId,
      state: "rejected",
    });
    expect(byName(await people(org), "Morgan Placeholder").eligibility).toBe("excluded");
  });
});
