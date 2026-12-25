/// <reference types="vite/client" />
import { beforeEach, describe, expect, it } from "vitest";
import { newTest, seedWorkspace, type T } from "../tests/convexSupport";
import type { Id } from "./_generated/dataModel";

let t: T;
let workspaceId: Id<"workspaces">;
beforeEach(async () => {
  t = newTest();
  workspaceId = await seedWorkspace(t);
});

const now = 1_000;
async function seedOrganization() {
  return t.run(async (ctx) => {
    const snapshotId = await ctx.db.insert("sourceSnapshots", {
      workspaceId,
      datasetKey: "roster",
      status: "active",
      expectedSha256: "a".repeat(64),
      provenance: { kind: "sanitized_fixture", originalSha256: "b".repeat(64), derivation: "test" },
      sourceUrl: "https://example.test",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      parserVersion: "test",
      baseSnapshotId: null,
      operationKey: "op",
      createdBy: "u",
      createdAt: now,
    } as never);
    return ctx.db.insert("organizations", {
      workspaceId,
      namespace: "mssp",
      externalId: "A9999",
      name: "Test ACO",
      nameHistory: [],
      rosterStatus: "active",
      lastRosterSnapshotId: snapshotId,
      states: [],
      track: "unknown",
      basicLevel: null,
      agreementPeriodNum: null,
      aip: null,
      pss: null,
      createdAt: now,
      updatedAt: now,
    });
  });
}
async function seedProfessional(kind: "external" | "beacon_member" = "external") {
  return t.run((ctx) =>
    ctx.db.insert("professionals", {
      workspaceId,
      displayName: "Synthetic Person",
      normalizedName: "synthetic person",
      kind,
      origin: "synthetic",
      createdBy: "u",
      createdAt: now,
      updatedAt: now,
    }),
  );
}

describe("V2 people schema", () => {
  it("accepts a coherent professional, affiliation, claim, run, edge, budget and suppression", async () => {
    const a = await seedProfessional("beacon_member");
    const b = await seedProfessional();
    const organizationId = await seedOrganization();
    const counts = await t.run(async (ctx) => {
      const runId = await ctx.db.insert("leadershipRuns", {
        workspaceId,
        organizationId,
        batchKey: "b1",
        requestKey: "r1",
        provider: "fixture",
        status: "completed",
        reservedTenths: 5,
        creditTenths: 3,
        counts: { leads: 3, accepted: 2, rejected: 1 },
        startedBy: "u",
        startedAt: now,
        completedAt: now,
      });
      const affiliationId = await ctx.db.insert("affiliations", {
        workspaceId,
        professionalId: b,
        targetOrganizationId: organizationId,
        employerName: "Synthetic Demo ACO",
        employerNormalized: "synthetic demo aco",
        title: "ACO Executive",
        roleCategory: "executive",
        reviewState: "unreviewed",
        observedAt: now,
        runId,
        origin: "synthetic",
      });
      await ctx.db.insert("evidenceClaims", {
        workspaceId,
        affiliationId,
        claimType: "responsibility",
        sourceKind: "first_party",
        url: "https://www.demo-aco.example/leadership",
        domain: "demo-aco.example",
        excerpt: "Synthetic excerpt",
        verification: "verified",
        checkedAt: now,
        runId,
      });
      await ctx.db.insert("networkEdges", {
        workspaceId,
        edgeKey: `relationship:${a}|${b}`,
        aId: a,
        bId: b,
        kind: "relationship",
        strength: "strong",
        basis: "synthetic_fixture",
        provider: "synthetic",
        note: "Synthetic fixture edge",
        observedAt: now,
        lastConfirmedAt: now,
        createdBy: "u",
        createdAt: now,
      });
      await ctx.db.insert("providerBudgets", {
        workspaceId,
        provider: "sixtyfour",
        limitTenths: 0,
        spentTenths: 0,
        reservedTenths: 0,
        updatedAt: now,
      });
      await ctx.db.insert("suppressions", {
        workspaceId,
        keyKind: "profile",
        keyHash: "a".repeat(64),
        createdBy: "u",
        createdAt: now,
      });
      return {
        affiliations: (
          await ctx.db
            .query("affiliations")
            .withIndex("by_workspace_target", (q) =>
              q.eq("workspaceId", workspaceId).eq("targetOrganizationId", organizationId),
            )
            .collect()
        ).length,
        runs: (
          await ctx.db
            .query("leadershipRuns")
            .withIndex("by_workspace_request", (q) =>
              q.eq("workspaceId", workspaceId).eq("requestKey", "r1"),
            )
            .collect()
        ).length,
        edges: (
          await ctx.db
            .query("networkEdges")
            .withIndex("by_workspace_edge", (q) =>
              q.eq("workspaceId", workspaceId).eq("edgeKey", `relationship:${a}|${b}`),
            )
            .collect()
        ).length,
      };
    });
    expect(counts).toEqual({ affiliations: 1, runs: 1, edges: 1 });
  });

  it("rejects invalid enum values and missing required fields", async () => {
    const a = await seedProfessional();
    const b = await seedProfessional();
    await expect(
      t.run((ctx) =>
        ctx.db.insert("professionals", {
          workspaceId,
          displayName: "x",
          normalizedName: "x",
          kind: "robot" as never,
          origin: "synthetic",
          createdBy: "u",
          createdAt: now,
          updatedAt: now,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      t.run((ctx) =>
        ctx.db.insert("professionals", {
          workspaceId,
          displayName: "x",
          kind: "external",
          origin: "synthetic",
          createdBy: "u",
          createdAt: now,
          updatedAt: now,
        } as never),
      ),
    ).rejects.toThrow();
    await expect(
      t.run((ctx) =>
        ctx.db.insert("networkEdges", {
          workspaceId,
          edgeKey: "k",
          aId: a,
          bId: b,
          kind: "relationship",
          strength: "best_friends" as never,
          basis: "manual_assertion",
          provider: "manual",
          observedAt: now,
          lastConfirmedAt: now,
          createdBy: "u",
          createdAt: now,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      t.run((ctx) =>
        ctx.db.insert("networkEdges", {
          workspaceId,
          edgeKey: "k",
          aId: a,
          bId: b,
          kind: "association",
          associationType: "shared_university" as never,
          basis: "manual_assertion",
          provider: "manual",
          observedAt: now,
          lastConfirmedAt: now,
          createdBy: "u",
          createdAt: now,
        }),
      ),
    ).rejects.toThrow();
  });

  it("indexes support the planned access patterns", async () => {
    const a = await seedProfessional();
    await t.run((ctx) => ctx.db.patch(a, { profileKey: "linkedin.com/in/synthetic-x" }));
    const found = await t.run((ctx) =>
      ctx.db
        .query("professionals")
        .withIndex("by_workspace_profile", (q) =>
          q.eq("workspaceId", workspaceId).eq("profileKey", "linkedin.com/in/synthetic-x"),
        )
        .collect(),
    );
    expect(found).toHaveLength(1);
    const kinds = await t.run((ctx) =>
      ctx.db
        .query("professionals")
        .withIndex("by_workspace_kind", (q) =>
          q.eq("workspaceId", workspaceId).eq("kind", "external"),
        )
        .collect(),
    );
    expect(kinds).toHaveLength(1);
  });
});
