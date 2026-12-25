/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { loadEnrichment } from "./enrichmentRead";
import { loadOrgContext } from "./lib/orgContext";

/**
 * M4.5: current qualification ages time-bound evidence against the day it is READ. The research ran on
 * 2026-12-10; one posting dated 2026-12-01 is current on 2026-12-20 and aged out by 2027-02-15.
 */
const RUN_DAY = new Date("2026-12-10T12:00:00.000Z");
const FRESH_DAY = new Date("2026-12-20T09:00:00.000Z");
const LATER_DAY = new Date("2027-02-15T09:00:00.000Z");

let t: T;
let ws: Id<"workspaces">;
let orgId: Id<"organizations">;
const admin = () => asUser(t, "admin1");

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(RUN_DAY);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => okBytes(fixtureBytes())),
  );
  t = newTest();
  ws = await seedWorkspace(t);
  await seedMember(t, ws, "admin1", ["admin", "analyst", "reviewer"]);
  await runImport(t, ws, fixtureBytes());
  orgId = (await t.run((ctx) => ctx.db.query("organizations").first()))?._id as Id<"organizations">;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Spec = { id: string; topic: string; signal: string; statement: string; date: string };
async function insertRun(specs: Spec[]) {
  const org = await t.run((ctx) => ctx.db.get(orgId));
  const name = org?.name ?? "Org";
  const externalId = org?.externalId ?? "A0";
  return t.run(async (ctx) => {
    const id = await ctx.db.insert("researchRuns", {
      workspaceId: ws,
      organizationId: orgId,
      externalId,
      status: "completed",
      mode: "live",
      model: "claude-sonnet-5-5",
      createdBy: "x",
      reservedMicros: 0,
      costMicros: 0,
      startedAt: Date.now(),
      completedAt: Date.now() + 1,
      result: {
        summary: "s",
        findings: specs.map((s) => ({
          id: s.id,
          kind: "fact",
          topic: s.topic,
          signal: s.signal,
          statement: s.statement,
          evidenceDate: s.date,
          confidence: "high",
          sources: [
            {
              url: `https://example.org/${s.id}`,
              title: name,
              retrievedAt: "2026-12-10T00:00:00.000Z",
              excerpt: `${name} describes this publicly.`,
            },
          ],
        })),
        opportunities: [],
        unknowns: [],
        rejected: { count: 0, reasons: [] },
      } as never,
    });
    for (const s of specs) {
      await ctx.db.insert("evidenceChecks", {
        workspaceId: ws,
        runId: id,
        findingId: s.id,
        url: `https://example.org/${s.id}`,
        outcome: "verified",
        method: "run_time",
        checkedAt: Date.now(),
      });
    }
    return id;
  });
}
const POSTING: Spec = {
  id: "h1",
  topic: "need",
  signal: "administrative_hiring",
  statement: "The ACO is hiring a Receptionist for its patient access desk.",
  date: "2026-12-01",
};
const STRONG_NEED: Spec = {
  id: "n1",
  topic: "need",
  signal: "workforce_or_capacity",
  statement: "The ACO reports staffing shortages across its care coordination teams.",
  date: "2026-11-01",
};

/** Every consumer's view of the same organization on the current day. */
async function everyConsumer() {
  const dir = (
    await admin().query(api.organizations.list, { workspaceId: ws, status: "active", limit: 600 })
  ).items.find((i) => i._id === orgId);
  const detail = await admin().query(api.organizations.get, {
    workspaceId: ws,
    organizationId: orgId,
  });
  const shortlist = (
    await admin().query(api.workspaceViews.shortlistList, { workspaceId: ws })
  ).find((r) => r.organizationId === orgId);
  const overview = await admin().query(api.workspaceViews.overview, { workspaceId: ws });
  const batch = await admin().mutation(api.discovery.run, {
    workspaceId: ws,
    requestKey: `freshness-${Date.now()}-padding-padding`,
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
  return { dir, detail, shortlist, overview, batch };
}
const needOf = (d: { qualification: { dimensions: { key: string; status: unknown }[] } }) =>
  d.qualification.dimensions.find((x) => x.key === "need")?.status ?? null;

describe("scores age against the evaluation date, consistently across consumers", () => {
  it("the same stored research is Moderate need on 2026-12-20 and Unknown on 2027-02-15, and every consumer agrees", async () => {
    await insertRun([POSTING]);
    await t.run((ctx) =>
      ctx.db.insert("shortlist", {
        workspaceId: ws,
        organizationId: orgId,
        addedBy: "x",
        addedAt: 1,
      }),
    );
    vi.setSystemTime(FRESH_DAY);
    const a = await everyConsumer();
    expect(needOf(a.detail)).toBe("moderate");
    expect(a.dir?.q.coverage).toBe(a.detail.qualification.coverage);
    expect(a.shortlist?.coverage).toBe(a.detail.qualification.coverage);
    expect(a.shortlist?.observedFit).toBe(a.detail.qualification.observedFit);
    const freshCoverage = a.detail.qualification.coverage;

    vi.setSystemTime(LATER_DAY);
    const b = await everyConsumer();
    expect(needOf(b.detail)).toBeNull();
    expect(b.detail.qualification.coverage).toBeLessThan(freshCoverage);
    expect(b.dir?.q.coverage).toBe(b.detail.qualification.coverage);
    expect(b.shortlist?.coverage).toBe(b.detail.qualification.coverage);
    expect(b.shortlist?.observedFit).toBe(b.detail.qualification.observedFit);
    const need = b.detail.qualification.dimensions.find((d) => d.key === "need");
    expect(need?.unknownReason).toMatch(/aged out as of 2027-02-15/);
    // (The test backend clock never moves backwards, so reproduction at a past date is proven in the domain tests.)
    // The directory and shortlist still describe the account as researched.
    expect(b.shortlist?.researched).toBe(true);
  });

  it("the aged finding is still stored and listed as historical research evidence", async () => {
    const runId = await insertRun([POSTING]);
    vi.setSystemTime(LATER_DAY);
    const runs = await admin().query(api.research.listForOrganization, {
      workspaceId: ws,
      organizationId: orgId,
    });
    const findings = runs[0]?.result?.findings ?? [];
    expect(findings.map((f) => f.id)).toEqual(["h1"]);
    expect(findings[0]?.evidenceDate).toBe("2026-12-01");
    const stored = await t.run((ctx) => ctx.db.get(runId));
    expect(stored?.result).toBeTruthy();
  });
});

describe("ageing evidence and approvals (no time-driven invalidation)", () => {
  const approveNow = async (run: Id<"researchRuns">) =>
    t.run(async (ctx) => {
      const org = await ctx.db.get(orgId);
      if (!org) throw new Error("org");
      const oc = await loadOrgContext(ctx as never, org, await loadEnrichment(ctx as never, ws));
      const draftId = await ctx.db.insert("outreachDrafts", {
        workspaceId: ws,
        organizationId: orgId,
        researchRunId: run,
        version: 1,
        source: "human_edit",
        content: { subject: "s", body: "b", discoveryQuestions: [] },
        contentHash: "h",
        createdBy: "x",
        costMicros: 0,
        evidenceFingerprint: oc.fingerprintKey,
        policyVersion: oc.qualification.policyVersion,
        createdAt: Date.now(),
      });
      await ctx.db.insert("approvals", {
        workspaceId: ws,
        organizationId: orgId,
        draftId,
        contentHash: "h",
        fingerprint: oc.fingerprintKey,
        briefMarkdown: "b",
        briefHash: "bh",
        approvedBy: "x",
        approvedAt: Date.now(),
      });
    });
  const state = () =>
    admin()
      .query(api.outreach.getForOrganization, { workspaceId: ws, organizationId: orgId })
      .then((v) => ({ approval: v.approval.state, basis: v.draft?.basis }));

  it("an approval whose score changed because evidence aged is stale on the next read (existing fingerprint check)", async () => {
    const run = await insertRun([POSTING]);
    vi.setSystemTime(FRESH_DAY);
    await approveNow(run);
    expect(await state()).toEqual({ approval: "approved", basis: "current" });
    vi.setSystemTime(LATER_DAY);
    expect(await state()).toEqual({ approval: "stale", basis: "outdated" });
  });

  it("ageing that changes no score or eligible evidence leaves the approval valid", async () => {
    const run = await insertRun([POSTING, STRONG_NEED]);
    vi.setSystemTime(FRESH_DAY);
    await approveNow(run);
    vi.setSystemTime(LATER_DAY);
    // Strong need already outranks the posting, so ageing it out changes nothing the fingerprint holds.
    expect(await state()).toEqual({ approval: "approved", basis: "current" });
  });
});
