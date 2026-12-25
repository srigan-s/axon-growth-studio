/// <reference types="vite/client" />

import { beforeEach, describe, expect, it } from "vitest";
import { asUser, newTest, seedMember, seedWorkspace, type T } from "../tests/convexSupport";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const DAY = 24 * 3600 * 1000;
let t: T;
let ws: Id<"workspaces">;
let other: Id<"workspaces">;
const admin = () => asUser(t, "admin1");
const overview = (as = admin(), workspaceId = ws) =>
  as.query(api.network.peopleOverview, { workspaceId });

async function seedOrg(externalId: string, workspaceId = ws) {
  return t.run(async (ctx) => {
    const snapshotId = await ctx.db.insert("sourceSnapshots", {
      workspaceId,
      datasetKey: "mssp_roster",
      status: "active",
      expectedSha256: "a".repeat(64),
      provenance: { kind: "sanitized_fixture", originalSha256: "b".repeat(64), derivation: "test" },
      sourceUrl: "https://example.test",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      parserVersion: "test",
      baseSnapshotId: null,
      operationKey: `op-${externalId}-${workspaceId}`,
      createdBy: "u",
      createdAt: 1,
    } as never);
    return ctx.db.insert("organizations", {
      workspaceId,
      namespace: "mssp",
      externalId,
      name: `Test ACO ${externalId}`,
      nameHistory: [],
      rosterStatus: "active",
      lastRosterSnapshotId: snapshotId,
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

/** An external person at an ACO. `verified` gives a first-party verified leadership claim; otherwise a candidate. */
async function seedPerson(
  orgId: Id<"organizations">,
  name: string,
  opts: { verified?: boolean; origin?: "manual" | "synthetic"; suppressed?: boolean } = {},
) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const id = await ctx.db.insert("professionals", {
      workspaceId: ws,
      displayName: name,
      normalizedName: name.toLowerCase(),
      kind: "external",
      origin: opts.origin ?? "manual",
      ...(opts.suppressed ? { suppressedAt: now } : {}),
      createdBy: "u",
      createdAt: now,
      updatedAt: now,
    });
    const aff = await ctx.db.insert("affiliations", {
      workspaceId: ws,
      professionalId: id,
      targetOrganizationId: orgId,
      employerName: "Test ACO",
      employerNormalized: "test aco",
      title: "Chief Executive Officer",
      roleCategory: "executive",
      reviewState: "unreviewed",
      observedAt: now,
      origin: opts.origin ?? "manual",
    });
    if (opts.verified !== false) {
      await ctx.db.insert("evidenceClaims", {
        workspaceId: ws,
        affiliationId: aff,
        claimType: "responsibility",
        sourceKind: "first_party",
        url: "https://www.real-aco.example/leadership",
        domain: "www.real-aco.example",
        excerpt: "test excerpt",
        verification: "verified",
        checkedAt: now - 10 * DAY,
      });
    }
    return id;
  });
}

const addMember = async (name: string) =>
  (await admin().mutation(api.network.addBeaconMember, { workspaceId: ws, displayName: name }))
    .professionalId as Id<"professionals">;
const connect = (a: Id<"professionals">, b: Id<"professionals">) =>
  admin().mutation(api.network.addEdge, {
    workspaceId: ws,
    aId: a,
    bId: b,
    kind: "relationship",
    strength: "connected",
  } as never);
const shortlist = (organizationId: Id<"organizations">) =>
  t.run((ctx) =>
    ctx.db.insert("shortlist", {
      workspaceId: ws,
      organizationId,
      addedBy: "u",
      addedAt: Date.now(),
    }),
  );
const markResearched = (org: Id<"organizations">, externalId: string) =>
  t.run(async (ctx) => {
    const runId = await ctx.db.insert("researchRuns", {
      workspaceId: ws,
      organizationId: org,
      externalId,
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
      organizationId: org,
      externalId,
      completedRunId: runId,
      completedAt: Date.now() - 500,
      attemptRunId: runId,
      attemptAt: Date.now() - 1000,
      attemptStatus: "completed",
    });
  });

beforeEach(async () => {
  t = newTest();
  ws = await seedWorkspace(t);
  other = await seedWorkspace(t, "Other workspace");
  await seedMember(t, ws, "admin1", ["admin"]);
  await seedMember(t, other, "otheradmin", ["admin"]);
});

describe("peopleOverview (dashboard)", () => {
  it("is all zeros for an empty workspace and requires membership", async () => {
    expect(await overview()).toMatchObject({
      truncated: false,
      accountsWithDecisionMakers: 0,
      accountsWithSupportedPaths: 0,
      verifiedLeaders: 0,
      relevantStakeholders: 0,
      paths: { direct: 0, oneIntermediary: 0, potential: 0 },
    });
    await expect(overview(asUser(t, "nobody"))).rejects.toThrow(/NOT_FOUND/);
  });

  it("counts accounts and people separately, and only verified people make an account count", async () => {
    const a = await seedOrg("A0001");
    const b = await seedOrg("A0002");
    await seedPerson(a, "Casey Leader");
    await seedPerson(a, "Drew Leader");
    await seedPerson(b, "Eli Candidate", { verified: false });
    const r = await overview();
    expect(r.accountsWithDecisionMakers).toBe(1);
    expect(r.verifiedLeaders).toBe(2);
  });

  it("counts a supported path once per account and keeps potential apart", async () => {
    const a = await seedOrg("A0001");
    const target = await seedPerson(a, "Casey Leader");
    await seedPerson(a, "Drew Leader");
    const m = await addMember("Riley Member");
    await connect(m, target);
    const r = await overview();
    expect(r.accountsWithSupportedPaths).toBe(1);
    expect(r.paths).toEqual({ direct: 1, oneIntermediary: 0, potential: 0 });
    expect(r.verifiedLeaders).toBe(2);
  });

  it("never counts synthetic or suppressed people, or people at synthetic ACOs", async () => {
    const real = await seedOrg("A0001");
    const syn = await seedOrg("SYN-0001");
    await seedPerson(real, "Gone Person", { suppressed: true });
    await seedPerson(real, "Fiction Person", { origin: "synthetic" });
    await seedPerson(syn, "Fiction Leader", { origin: "synthetic" });
    expect(await overview()).toMatchObject({
      accountsWithDecisionMakers: 0,
      verifiedLeaders: 0,
    });
  });

  it("sorts shortlisted accounts into research, leadership, network and review next steps", async () => {
    const needsResearch = await seedOrg("A0001");
    const needsLeadership = await seedOrg("A0002");
    const needsNetwork = await seedOrg("A0003");
    const needsReview = await seedOrg("A0004");
    const done = await seedOrg("A0005");
    for (const [o, id] of [
      [needsResearch, "A0001"],
      [needsLeadership, "A0002"],
      [needsNetwork, "A0003"],
      [needsReview, "A0004"],
      [done, "A0005"],
    ] as const) {
      await shortlist(o);
      if (id !== "A0001") await markResearched(o, id);
    }
    await seedPerson(needsNetwork, "Net Leader");
    await seedPerson(needsReview, "Rev Candidate", { verified: false });
    const target = await seedPerson(done, "Done Leader");
    await connect(await addMember("Riley Member"), target);
    const { next } = await overview();
    expect(next.research.items.map((i) => i.externalId)).toEqual(["A0001"]);
    expect(next.leadership.items.map((i) => i.externalId)).toEqual(["A0002"]);
    expect(next.network.items.map((i) => i.externalId)).toEqual(["A0003"]);
    expect(next.review.items.map((i) => i.externalId)).toEqual(["A0004"]);
    expect(
      next.research.count + next.leadership.count + next.network.count + next.review.count,
    ).toBe(4);
  });

  it("does not leak another workspace's people", async () => {
    const a = await seedOrg("A0001");
    await seedPerson(a, "Casey Leader");
    const r = await asUser(t, "otheradmin").query(api.network.peopleOverview, {
      workspaceId: other,
    });
    expect(r.verifiedLeaders).toBe(0);
  });
});
