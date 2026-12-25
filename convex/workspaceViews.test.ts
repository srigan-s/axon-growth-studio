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

// Count full-workspace enrichment reads. The real failure (Block G authenticated regression) was
// `overview` scoring each organization with its own full read of every scoring dataset, which on
// the real 511-organization data exceeded Convex's 1 second query limit. Fixture-sized data never
// reaches that limit, so the invariant is asserted on the number of reads instead of on time.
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

const RESEARCHED = 3;
let t: T;
let workspaceId: Id<"workspaces">;
let orgIds: Id<"organizations">[] = [];

const researchResult = (n: number) => ({
  summary: "s",
  findings: [
    {
      id: "f1",
      kind: "fact",
      topic: "need",
      signal: null,
      statement: `Mocked need fact ${n} stated by the cited public source.`,
      evidenceDate: "2026-09",
      confidence: "high",
      sources: [
        {
          url: "https://example.org/a",
          title: "a",
          retrievedAt: "2026-12-10T00:00:00.000Z",
          excerpt: "",
        },
      ],
    },
  ],
  opportunities: [],
  unknowns: [],
  rejected: { count: 0, reasons: [] },
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => okBytes(fixtureBytes())),
  );
  loads.count = 0;
  t = newTest();
  workspaceId = await seedWorkspace(t);
  await seedMember(t, workspaceId, "admin1", ["admin", "analyst", "reviewer"]);
  await runImport(t, workspaceId, fixtureBytes());
  const orgs = await t.run((ctx) => ctx.db.query("organizations").take(RESEARCHED));
  orgIds = orgs.map((o) => o._id);
  expect(orgIds).toHaveLength(RESEARCHED);
  // The shape of the real workspace: every researched organization also has a draft and a
  // shortlist row, so the same organization appears in several sections of the overview.
  await t.run(async (ctx) => {
    let n = 0;
    for (const organizationId of orgIds) {
      n += 1;
      const runId = await ctx.db.insert("researchRuns", {
        workspaceId,
        organizationId,
        externalId: `A${n}`,
        status: "completed",
        mode: "live",
        model: "claude-sonnet-5-5",
        createdBy: "x",
        reservedMicros: 0,
        costMicros: 0,
        startedAt: 1_000 + n,
        completedAt: 2_000 + n,
        result: researchResult(n),
      });
      await ctx.db.insert("outreachDrafts", {
        workspaceId,
        organizationId,
        researchRunId: runId,
        version: 1,
        source: "model",
        content: { subject: "s", body: "b", discoveryQuestions: ["q"] },
        contentHash: `hash-${n}`,
        createdBy: "x",
        costMicros: 0,
        createdAt: 3_000 + n,
      });
      await ctx.db.insert("shortlist", {
        workspaceId,
        organizationId,
        addedBy: "x",
        addedAt: 4_000 + n,
      });
    }
  });
  loads.count = 0; // seeding and import are not the code under test
});

describe("workspace views read the workspace enrichment once per query", () => {
  it("overview loads enrichment once even when organizations appear in several sections", async () => {
    const data = await asUser(t, "admin1").query(api.workspaceViews.overview, { workspaceId });
    expect(loads.count).toBe(1);
    // Behaviour is unchanged: all organizations are reported once in each section that applies.
    expect(data.researched).toBe(RESEARCHED);
    expect(data.recent).toHaveLength(RESEARCHED);
    expect(data.pending).toHaveLength(RESEARCHED);
    expect(data.shortlistPreview).toHaveLength(RESEARCHED);
    expect(new Set(data.recent.map((r) => r.externalId)).size).toBe(RESEARCHED);
    expect(data.recentActivity.map(({ at, kind }) => ({ at, kind }))).toEqual(
      [RESEARCHED, RESEARCHED - 1, RESEARCHED - 2].map((n) => ({ at: 3_000 + n, kind: "draft" })),
    );
  });

  it("counts historical runs without summaries together with newer runs that have them", async () => {
    // The real regression: 3 early runs had no researchSummaries rows, 2 later runs did, and the
    // overview then reported only the 2 summarised organizations.
    const more = await t.run((ctx) => ctx.db.query("organizations").take(RESEARCHED + 2));
    expect(more).toHaveLength(RESEARCHED + 2);
    await t.run(async (ctx) => {
      let n = 10;
      for (const o of more.slice(RESEARCHED)) {
        n += 1;
        const runId = await ctx.db.insert("researchRuns", {
          workspaceId,
          organizationId: o._id,
          externalId: o.externalId,
          status: "completed",
          mode: "live",
          model: "claude-sonnet-5-5",
          createdBy: "x",
          reservedMicros: 0,
          costMicros: 0,
          startedAt: 10_000 + n,
          completedAt: 11_000 + n,
          result: researchResult(n),
        });
        await ctx.db.insert("researchSummaries", {
          workspaceId,
          organizationId: o._id,
          externalId: o.externalId,
          completedRunId: runId,
          completedAt: 11_000 + n,
          attemptRunId: runId,
          attemptAt: 10_000 + n,
          attemptStatus: "completed",
        });
      }
    });
    const stored = await t.run(async (ctx) =>
      (await ctx.db.query("researchRuns").collect()).filter((r) => r.status === "completed"),
    );
    const data = await asUser(t, "admin1").query(api.workspaceViews.overview, { workspaceId });
    expect(data.researched).toBe(new Set(stored.map((r) => r.organizationId)).size);
    expect(data.researched).toBe(RESEARCHED + 2);
    expect(data.recent).toHaveLength(RESEARCHED + 2);
    // Newest first: the two summarised organizations, then the legacy ones.
    const ids = data.recent.map((r) => r.organizationId);
    expect(ids.slice(0, 2).sort()).toEqual(
      more
        .slice(RESEARCHED)
        .map((o) => o._id)
        .sort(),
    );
    expect(new Set(ids).size).toBe(RESEARCHED + 2);
  });

  it("the shortlist loads enrichment once regardless of how many organizations are shortlisted", async () => {
    const rows = await asUser(t, "admin1").query(api.workspaceViews.shortlistList, { workspaceId });
    expect(rows).toHaveLength(RESEARCHED);
    expect(loads.count).toBe(1);
    expect(rows.every((r) => r.researched)).toBe(true);
  });

  it("still refuses non-members (the fix does not relax authorization)", async () => {
    await expect(
      asUser(t, "stranger").query(api.workspaceViews.overview, { workspaceId }),
    ).rejects.toThrow();
    await expect(
      asUser(t, "stranger").query(api.workspaceViews.shortlistList, { workspaceId }),
    ).rejects.toThrow();
    expect(loads.count).toBe(0);
  });
});
