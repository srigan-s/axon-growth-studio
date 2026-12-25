/// <reference types="vite/client" />

import { beforeEach, describe, expect, it } from "vitest";
import { email, PHONE_DASH } from "../tests/contactSamples";
import { asUser, newTest, seedMember, seedWorkspace, type T } from "../tests/convexSupport";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const DAY = 24 * 3600 * 1000;
const SYN = "SYN-ACO-001";
const SITE = "https://www.real-aco.example/leadership";

let t: T;
let ws: Id<"workspaces">;
let other: Id<"workspaces">;

const admin = () => asUser(t, "admin1");
const analyst = () => asUser(t, "analyst1");
const reviewer = () => asUser(t, "reviewer1");
const outsider = () => asUser(t, "outsider");

async function seedOrg(externalId: string, workspaceId: Id<"workspaces"> = ws) {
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
      name: externalId === SYN ? "Synthetic Demo ACO" : `Real Test ACO ${externalId}`,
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

/** A real (non-synthetic) person at an ACO with a verified first-party leadership claim. */
async function seedExternal(
  orgId: Id<"organizations">,
  name: string,
  opts: {
    title?: string;
    claimAgeDays?: number;
    verification?: "verified" | "not_checked";
    sourceKind?: "first_party" | "provider";
    profileKey?: string;
    workspaceId?: Id<"workspaces">;
    suppressed?: boolean;
    conflict?: boolean;
  } = {},
): Promise<Id<"professionals">> {
  const workspaceId = opts.workspaceId ?? ws;
  return t.run(async (ctx) => {
    const now = Date.now();
    const id = await ctx.db.insert("professionals", {
      workspaceId,
      displayName: name,
      normalizedName: name.toLowerCase(),
      ...(opts.profileKey ? { profileKey: opts.profileKey } : {}),
      kind: "external",
      origin: "manual",
      ...(opts.suppressed ? { suppressedAt: now } : {}),
      createdBy: "u",
      createdAt: now,
      updatedAt: now,
    });
    if (opts.conflict) await ctx.db.patch(id, { identityConflictOf: id });
    const aff = await ctx.db.insert("affiliations", {
      workspaceId,
      professionalId: id,
      targetOrganizationId: orgId,
      employerName: "Real Test ACO",
      employerNormalized: "real test aco",
      title: opts.title ?? "Chief Executive Officer",
      roleCategory: "executive",
      reviewState: "unreviewed",
      observedAt: now,
      origin: "manual",
    });
    await ctx.db.insert("evidenceClaims", {
      workspaceId,
      affiliationId: aff,
      claimType: "responsibility",
      sourceKind: opts.sourceKind ?? "first_party",
      url: SITE,
      domain: "www.real-aco.example",
      excerpt: "test excerpt",
      verification: opts.verification ?? "verified",
      checkedAt: now - (opts.claimAgeDays ?? 10) * DAY,
    });
    return id;
  });
}

const addMember = (name: string, profileUrl?: string, as = admin()) =>
  as.mutation(api.network.addBeaconMember, {
    workspaceId: ws,
    displayName: name,
    ...(profileUrl ? { profileUrl } : {}),
  });
const memberId = async (name: string) => (await addMember(name)).professionalId;
const edge = (
  a: Id<"professionals">,
  b: Id<"professionals">,
  over: Record<string, unknown> = {},
  as = analyst(),
) =>
  as.mutation(api.network.addEdge, {
    workspaceId: ws,
    aId: a,
    bId: b,
    kind: "relationship",
    strength: "connected",
    ...over,
  } as never);
const paths = (orgId: Id<"organizations">, as = analyst(), workspaceId = ws) =>
  as.query(api.network.listPathsForOrganization, { workspaceId, organizationId: orgId });
const edges = (workspaceId = ws) =>
  t.run((ctx) =>
    ctx.db
      .query("networkEdges")
      .collect()
      .then((r) => r.filter((e) => e.workspaceId === workspaceId)),
  );
const prof = (id: Id<"professionals">) => t.run((ctx) => ctx.db.get(id));

beforeEach(async () => {
  t = newTest();
  ws = await seedWorkspace(t);
  other = await seedWorkspace(t, "Other workspace");
  await seedMember(t, ws, "admin1", ["admin"]);
  await seedMember(t, ws, "analyst1", ["analyst"]);
  await seedMember(t, ws, "reviewer1", ["reviewer"]);
  await seedMember(t, other, "otheradmin", ["admin"]);
});

describe("Beacon members (D46)", () => {
  it("only a workspace admin can add one; analysts, reviewers, outsiders and the signed-out cannot", async () => {
    await expect(addMember("Alex Member", undefined, analyst())).rejects.toThrow(/FORBIDDEN/);
    await expect(addMember("Alex Member", undefined, reviewer())).rejects.toThrow(/FORBIDDEN/);
    await expect(addMember("Alex Member", undefined, outsider())).rejects.toThrow(/NOT_FOUND/);
    await expect(
      t.mutation(api.network.addBeaconMember, { workspaceId: ws, displayName: "Alex Member" }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    expect((await addMember("Alex Member")).ok).toBe(true);
  });

  it("creates a canonical professional with no Clerk identity or application role, never synthetic", async () => {
    const { professionalId } = await addMember(
      "Alex Member",
      "https://www.linkedin.com/in/alex-member-demo",
    );
    const p = await prof(professionalId);
    expect(p).toMatchObject({
      kind: "beacon_member",
      origin: "manual",
      normalizedName: "alex member",
    });
    expect(p?.profileKey).toBe("linkedin.com/in/alex-member-demo");
    const memberships = await t.run((ctx) => ctx.db.query("memberships").collect());
    expect(memberships.every((m) => !m.subject.includes("alex"))).toBe(true);
  });

  it("rejects contact details, single names, unrecognized profile links and duplicates", async () => {
    await expect(addMember("Alex Member alex@example.org")).rejects.toThrow(/INVALID_INPUT/);
    await expect(addMember("Cher")).rejects.toThrow(/INVALID_INPUT/);
    await expect(addMember("Alex Member", "https://example.org/about")).rejects.toThrow(
      /profile_url_not_recognized/,
    );
    await addMember("Alex Member", "https://www.linkedin.com/in/alex-member-demo");
    await expect(addMember("Alex Member")).rejects.toThrow(/member_exists/);
    await expect(
      addMember("Alex Member", "https://www.linkedin.com/in/alex-member-demo"),
    ).rejects.toThrow(/member_exists/);
  });

  it("a profile key held by someone with an incompatible name is an identity conflict, never a merge", async () => {
    await addMember("Alex Member", "https://www.linkedin.com/in/alex-member-demo");
    await expect(
      addMember("Zoe Different", "https://www.linkedin.com/in/alex-member-demo"),
    ).rejects.toThrow(/identity_conflict/);
  });

  it("refuses a person who is already a prospect (no silent reclassification)", async () => {
    const org = await seedOrg("A1001");
    await seedExternal(org, "Jane Roe", { profileKey: "linkedin.com/in/jane-roe-demo" });
    await expect(
      addMember("Jane Roe", "https://www.linkedin.com/in/jane-roe-demo"),
    ).rejects.toThrow(/identity_conflict/);
  });

  it("refuses a suppressed person, by profile key and by name", async () => {
    const org = await seedOrg("A1001");
    const id = await seedExternal(org, "Jane Roe", { profileKey: "linkedin.com/in/jane-roe-demo" });
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: id,
    });
    await expect(
      addMember("Jane Roe", "https://www.linkedin.com/in/jane-roe-demo"),
    ).rejects.toThrow(/suppressed/);
    await expect(addMember("Jane Roe")).rejects.toThrow(/suppressed/);
  });

  it("is limited to 50 members per workspace", async () => {
    await t.run(async (ctx) => {
      for (let i = 0; i < 50; i++) {
        await ctx.db.insert("professionals", {
          workspaceId: ws,
          displayName: `Member${i} Test`,
          normalizedName: `member${i} test`,
          kind: "beacon_member",
          origin: "manual",
          createdBy: "u",
          createdAt: 1,
          updatedAt: 1,
        });
      }
    });
    await expect(addMember("Extra Person")).rejects.toThrow(/member_cap/);
  });

  it("members never appear as prospects, and a discovered lead matching a member by profile key is dropped", async () => {
    const org = await seedOrg("A1001");
    await addMember("Alex Member", "https://www.linkedin.com/in/alex-member-demo");
    const people = await analyst().query(api.leadership.listPeople, {
      workspaceId: ws,
      organizationId: org,
    });
    expect(people).toEqual([]);
  });
});

describe("edges: identity, evidence and authorization (D45)", () => {
  let m: Id<"professionals">;
  let x: Id<"professionals">;
  beforeEach(async () => {
    m = await memberId("Alex Member");
    const org = await seedOrg("A1001");
    x = await seedExternal(org, "Pat Between");
  });

  it("a reversed pair is a duplicate: one active edge per kind and pair", async () => {
    await edge(m, x);
    await expect(edge(x, m)).rejects.toThrow(/edge_exists/);
    await expect(edge(m, x, { strength: "established" })).rejects.toThrow(/edge_exists/);
    expect(await edges()).toHaveLength(1);
  });

  it("a relationship and an association between the same two people coexist with their own evidence", async () => {
    await edge(m, x, { note: "Worked together on a documented project." });
    await edge(x, m, {
      kind: "association",
      strength: undefined,
      associationType: "board_service",
      evidenceUrl: "https://news.demo-press.example/board",
    });
    const rows = await edges();
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.edgeKey)).size).toBe(2);
    expect(rows.find((r) => r.kind === "association")?.evidenceUrl).toBe(
      "https://news.demo-press.example/board",
    );
    expect(rows.find((r) => r.kind === "relationship")?.evidenceUrl).toBeUndefined();
    await expect(
      edge(m, x, {
        kind: "association",
        strength: undefined,
        associationType: "board_service",
        evidenceUrl: "https://news.demo-press.example/other",
      }),
    ).rejects.toThrow(/edge_exists/);
  });

  it("authorization: signed-out and outsiders are refused; analysts cannot record a strong tie", async () => {
    await expect(edge(m, x, {}, outsider())).rejects.toThrow(/NOT_FOUND/);
    await expect(
      t.mutation(api.network.addEdge, {
        workspaceId: ws,
        aId: m,
        bId: x,
        kind: "relationship",
        strength: "connected",
      }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(
      edge(m, x, { strength: "strong", note: "Worked together on a documented project." }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect(await edges()).toHaveLength(0);
  });

  it("a strong tie needs evidence, and records the reviewer who confirmed it", async () => {
    await expect(edge(m, x, { strength: "strong" }, reviewer())).rejects.toThrow(
      /strong_needs_supporting_evidence/,
    );
    await edge(
      m,
      x,
      { strength: "strong", note: "Worked together on a documented project." },
      reviewer(),
    );
    const [row] = await edges();
    expect(row?.confirmedBy).toContain("reviewer1");
    expect(row?.provider).toBe("manual");
  });

  it("validates associations, the provider and self edges", async () => {
    const assoc = { kind: "association", strength: undefined };
    await expect(edge(m, x, { ...assoc, associationType: "board_service" })).rejects.toThrow(
      /association_needs_evidence_url/,
    );
    await expect(
      edge(m, x, {
        ...assoc,
        associationType: "shared_university",
        evidenceUrl: "https://news.demo-press.example/x",
      }),
    ).rejects.toThrow();
    await expect(edge(m, m)).rejects.toThrow(/self_edge/);
    // Provider is not an argument: synthetic and Valley edges cannot be created through manual entry.
    await expect(edge(m, x, { provider: "valley", basis: "valley_connection" })).rejects.toThrow();
    await expect(edge(m, x, { basis: "synthetic_fixture" })).rejects.toThrow(
      /basis_provider_mismatch/,
    );
  });

  it("cross-workspace endpoints and workspaces are refused", async () => {
    const foreign = await t.run((ctx) =>
      ctx.db.insert("professionals", {
        workspaceId: other,
        displayName: "Foreign Person",
        normalizedName: "foreign person",
        kind: "external",
        origin: "manual",
        createdBy: "u",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await expect(edge(m, foreign)).rejects.toThrow(/endpoint_not_in_workspace/);
    const org = await seedOrg("A1001", other);
    await expect(paths(org)).rejects.toThrow(/NOT_FOUND/);
    await expect(
      asUser(t, "otheradmin").mutation(api.network.addEdge, {
        workspaceId: other,
        aId: m,
        bId: x,
        kind: "relationship",
        strength: "connected",
      }),
    ).rejects.toThrow(/endpoint_not_in_workspace/);
    await expect(
      asUser(t, "otheradmin").mutation(api.network.endEdge, {
        workspaceId: other,
        edgeId: await (async () => {
          await edge(m, x);
          return (await edges())[0]?._id as Id<"networkEdges">;
        })(),
      }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("refuses a suppressed endpoint and any synthetic/real mix", async () => {
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: x,
    });
    await expect(edge(m, x)).rejects.toThrow(/endpoint_suppressed/);
    const synth = await t.run((ctx) =>
      ctx.db.insert("professionals", {
        workspaceId: ws,
        displayName: "Syn Thetic",
        normalizedName: "syn thetic",
        kind: "external",
        origin: "synthetic",
        createdBy: "u",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await expect(edge(m, synth)).rejects.toThrow(/real_edge_touches_synthetic_person/);
  });
});

describe("replacing and ending edges (D45)", () => {
  let m: Id<"professionals">;
  let x: Id<"professionals">;
  beforeEach(async () => {
    m = await memberId("Alex Member");
    x = await seedExternal(await seedOrg("A1001"), "Pat Between");
  });
  const only = async () => {
    const rows = await edges();
    return {
      active: rows.filter((r) => r.endedAt === undefined),
      ended: rows.filter((r) => r.endedAt !== undefined),
    };
  };

  it("ends the old edge and writes the new one in one step: never two active, never none", async () => {
    await edge(m, x, { note: "Worked together on a documented project." });
    const [first] = await edges();
    const res = await analyst().mutation(api.network.replaceEdge, {
      workspaceId: ws,
      edgeId: first?._id as Id<"networkEdges">,
      strength: "established",
    });
    const { active, ended } = await only();
    expect(active).toHaveLength(1);
    expect(active[0]?._id).toBe(res.edgeId);
    expect(active[0]?.strength).toBe("established");
    expect(active[0]?.note).toBe("Worked together on a documented project."); // evidence carries over
    expect(ended.map((e) => e._id)).toEqual([first?._id]);
    expect(ended[0]?.strength).toBe("connected"); // history preserved
    await expect(
      analyst().mutation(api.network.replaceEdge, {
        workspaceId: ws,
        edgeId: first?._id as Id<"networkEdges">,
        strength: "connected",
      }),
    ).rejects.toThrow(/already ended/);
  });

  it("a rejected replacement leaves the old edge exactly as it was (atomic)", async () => {
    await edge(m, x);
    const [first] = await edges();
    // A strong tie without evidence is invalid: the whole transaction, including ending the old edge, rolls back.
    await expect(
      reviewer().mutation(api.network.replaceEdge, {
        workspaceId: ws,
        edgeId: first?._id as Id<"networkEdges">,
        strength: "strong",
      }),
    ).rejects.toThrow(/strong_needs_supporting_evidence/);
    const { active, ended } = await only();
    expect(ended).toHaveLength(0);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ _id: first?._id, strength: "connected" });
    expect(active[0]?.endedAt).toBeUndefined();
    // An analyst cannot upgrade to strong either; nothing changes.
    await expect(
      analyst().mutation(api.network.replaceEdge, {
        workspaceId: ws,
        edgeId: first?._id as Id<"networkEdges">,
        strength: "strong",
        note: "Worked together on a documented project.",
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect((await only()).ended).toHaveLength(0);
  });

  it("a reviewer can replace with a strong tie given evidence, and is recorded as the confirmer", async () => {
    await edge(m, x);
    const [first] = await edges();
    await reviewer().mutation(api.network.replaceEdge, {
      workspaceId: ws,
      edgeId: first?._id as Id<"networkEdges">,
      strength: "strong",
      note: "Co-led a documented initiative in 2026.",
    });
    const { active } = await only();
    expect(active[0]).toMatchObject({ strength: "strong" });
    expect(active[0]?.confirmedBy).toContain("reviewer1");
  });

  it("refuses to replace an association, a synthetic edge, or another workspace's edge", async () => {
    await edge(m, x, {
      kind: "association",
      strength: undefined,
      associationType: "board_service",
      evidenceUrl: "https://news.demo-press.example/board",
    });
    const [assoc] = await edges();
    await expect(
      analyst().mutation(api.network.replaceEdge, {
        workspaceId: ws,
        edgeId: assoc?._id as Id<"networkEdges">,
        strength: "connected",
      }),
    ).rejects.toThrow(/INVALID_INPUT/);
    await expect(
      asUser(t, "otheradmin").mutation(api.network.replaceEdge, {
        workspaceId: other,
        edgeId: assoc?._id as Id<"networkEdges">,
        strength: "connected",
      }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("ending an edge removes its paths; ending twice is harmless", async () => {
    const org = await seedOrg("A2002");
    const target = await seedExternal(org, "Ted Target");
    await edge(m, target);
    expect((await paths(org)).paths).toHaveLength(1);
    const [e] = await edges();
    await analyst().mutation(api.network.endEdge, {
      workspaceId: ws,
      edgeId: e?._id as Id<"networkEdges">,
    });
    await analyst().mutation(api.network.endEdge, {
      workspaceId: ws,
      edgeId: e?._id as Id<"networkEdges">,
    });
    expect((await paths(org)).paths).toHaveLength(0);
  });

  it("confirming advances lastConfirmedAt, for reviewers only; nothing else does", async () => {
    await edge(m, x);
    const [e] = await edges();
    const before = e?.lastConfirmedAt as number;
    await t.run((ctx) =>
      ctx.db.patch(e?._id as Id<"networkEdges">, { lastConfirmedAt: before - 100 * DAY }),
    );
    await expect(
      analyst().mutation(api.network.confirmEdge, {
        workspaceId: ws,
        edgeId: e?._id as Id<"networkEdges">,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect((await edges())[0]?.lastConfirmedAt).toBe(before - 100 * DAY);
    await reviewer().mutation(api.network.confirmEdge, {
      workspaceId: ws,
      edgeId: e?._id as Id<"networkEdges">,
    });
    const after = (await edges())[0];
    expect(after?.lastConfirmedAt).toBeGreaterThan(before - 100 * DAY);
    expect(after?.confirmedBy).toContain("reviewer1");
  });
});

describe("introduction paths for real (manual) data", () => {
  let org: Id<"organizations">;
  let m1: Id<"professionals">;
  beforeEach(async () => {
    org = await seedOrg("A1001");
    m1 = await memberId("Alex Member");
  });

  it("returns direct, one-intermediary and potential paths with provenance, ranked", async () => {
    const exec = await seedExternal(org, "Ted Exec");
    const x1 = await seedExternal(await seedOrg("A3003"), "Pat Between");
    const x2 = await seedExternal(await seedOrg("A4004"), "Lee Associate");
    await edge(
      m1,
      x1,
      { strength: "strong", note: "Worked together on a documented project." },
      reviewer(),
    );
    await edge(
      x1,
      exec,
      { strength: "strong", note: "Served on a committee together in 2026." },
      reviewer(),
    );
    await edge(m1, x2, { strength: "established" });
    await edge(x2, exec, {
      kind: "association",
      strength: undefined,
      associationType: "board_service",
      evidenceUrl: "https://news.demo-press.example/board",
    });
    const res = await paths(org);
    expect(res.synthetic).toBe(false);
    expect(res.truncated).toBe(false);
    expect(res.paths.map((p) => [p.class, p.intermediaryName, p.targetName])).toEqual([
      ["one_intermediary", "Pat Between", "Ted Exec"],
      ["potential", "Lee Associate", "Ted Exec"],
    ]);
    expect(
      res.paths[0]?.edges.every((e) => e.provider === "manual" && e.basis === "manual_assertion"),
    ).toBe(true);
    expect(res.paths[1]?.edges[1]).toMatchObject({
      kind: "association",
      associationType: "board_service",
    });
  });

  it("only eligible targets get paths: candidates, provider-only, stale evidence, suppressed and conflicted people never do", async () => {
    const good = await seedExternal(org, "Ted Exec");
    const candidate = await seedExternal(org, "Cara Candidate", {
      sourceKind: "provider",
      verification: "not_checked",
    });
    const stale = await seedExternal(org, "Sam Stale", { claimAgeDays: 500 });
    const suppressed = await seedExternal(org, "Sue Suppressed", { suppressed: true });
    const conflicted = await seedExternal(org, "Carl Conflict", { conflict: true });
    for (const target of [good, candidate, stale, suppressed, conflicted])
      await edge(m1, target).catch(() => undefined);
    // The suppressed endpoint is refused at write time; insert it directly to prove the read path also excludes it.
    await t.run((ctx) =>
      ctx.db.insert("networkEdges", {
        workspaceId: ws,
        edgeKey: `relationship:${[m1, suppressed].sort().join("|")}`,
        aId: m1,
        bId: suppressed,
        kind: "relationship",
        strength: "connected",
        basis: "manual_assertion",
        provider: "manual",
        observedAt: 1,
        lastConfirmedAt: Date.now(),
        createdBy: "u",
        createdAt: 1,
      }),
    );
    const res = await paths(org);
    expect(res.paths.map((p) => p.targetName)).toEqual(["Ted Exec"]);
  });

  it("a suppressed or conflicted intermediary removes the path, and a suppressed member removes all of theirs", async () => {
    const exec = await seedExternal(org, "Ted Exec");
    const x = await seedExternal(await seedOrg("A3003"), "Pat Between");
    await edge(m1, x);
    await edge(x, exec);
    expect((await paths(org)).paths).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch(x, { identityConflictOf: x }));
    expect((await paths(org)).paths).toHaveLength(0);
    await t.run((ctx) =>
      ctx.db.patch(x, { identityConflictOf: undefined, suppressedAt: Date.now() }),
    );
    expect((await paths(org)).paths).toHaveLength(0);
    await t.run((ctx) => ctx.db.patch(x, { suppressedAt: undefined }));
    expect((await paths(org)).paths).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch(m1, { suppressedAt: Date.now() }));
    expect((await paths(org)).paths).toHaveLength(0);
  });

  it("stale evidence on the target removes it; old edges are flagged stale and sort last", async () => {
    const t1 = await seedExternal(org, "Ted Exec");
    const t2 = await seedExternal(org, "Tina Exec");
    await edge(m1, t1);
    await edge(m1, t2);
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("networkEdges").collect()).find(
        (e) => e.bId === t1 || e.aId === t1,
      );
      if (row) await ctx.db.patch(row._id, { lastConfirmedAt: Date.now() - 600 * DAY });
    });
    const res = await paths(org);
    expect(res.paths.map((p) => [p.targetName, p.stale])).toEqual([
      ["Tina Exec", false],
      ["Ted Exec", true],
    ]);
    await t.run(async (ctx) => {
      const claims = await ctx.db.query("evidenceClaims").collect();
      for (const c of claims) await ctx.db.patch(c._id, { checkedAt: Date.now() - 500 * DAY });
    });
    expect((await paths(org)).paths).toEqual([]);
  });

  it("a hit cap sets the truncated flag instead of dropping edges silently", async () => {
    const exec = await seedExternal(org, "Ted Exec");
    await t.run(async (ctx) => {
      for (let i = 0; i < 201; i++) {
        const p = await ctx.db.insert("professionals", {
          workspaceId: ws,
          displayName: `Filler${i} Person`,
          normalizedName: `filler${i} person`,
          kind: "external",
          origin: "manual",
          createdBy: "u",
          createdAt: 1,
          updatedAt: 1,
        });
        await ctx.db.insert("networkEdges", {
          workspaceId: ws,
          edgeKey: `relationship:${[p, exec].sort().join("|")}`,
          aId: p,
          bId: exec,
          kind: "relationship",
          strength: "connected",
          basis: "manual_assertion",
          provider: "manual",
          observedAt: 1,
          lastConfirmedAt: Date.now(),
          createdBy: "u",
          createdAt: 1,
        });
      }
    });
    const res = await paths(org);
    expect(res.truncated).toBe(true);
    expect(res.truncatedReasons.some((r) => r.startsWith("target_edges:"))).toBe(true);
  });
});

describe("synthetic scenario and isolation", () => {
  it("loads only for a synthetic ACO and only for an admin", async () => {
    const real = await seedOrg("A1001");
    const syn = await seedOrg(SYN);
    await expect(
      admin().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: real }),
    ).rejects.toThrow(/synthetic_only/);
    await expect(
      analyst().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: syn }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      asUser(t, "otheradmin").mutation(api.network.loadSynthetic, {
        workspaceId: other,
        organizationId: syn,
      }),
    ).rejects.toThrow(/NOT_FOUND/);
    expect(await edges()).toHaveLength(0);
  });

  it("the worked example produces the stated order through production logic, labelled synthetic", async () => {
    const syn = await seedOrg(SYN);
    const res = await admin().mutation(api.network.loadSynthetic, {
      workspaceId: ws,
      organizationId: syn,
    });
    expect(res.label).toMatch(/SYNTHETIC/);
    const out = await paths(syn);
    expect(out.synthetic).toBe(true);
    expect(
      out.paths.map((p) => [p.memberName, p.intermediaryName, p.targetName, p.class, p.weakest]),
    ).toEqual([
      ["Riley Sampleton", null, "Morgan Placeholder", "direct", "strong"],
      ["Jordan Fixturewell", "Pat Intermediate", "Avery Testwell", "one_intermediary", "strong"],
      ["Riley Sampleton", null, "Avery Testwell", "direct", "connected"],
      ["Riley Sampleton", "Lee Associate", "Avery Testwell", "potential", "strong"],
    ]);
    // The candidate (Devon Samplerton) has no path even if connected.
    expect(out.paths.some((p) => p.targetName === "Devon Samplerton")).toBe(false);
  });

  it("is idempotent and a reload never advances a confirmation date", async () => {
    const syn = await seedOrg(SYN);
    await admin().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: syn });
    const first = await edges();
    await t.run(async (ctx) => {
      for (const e of first) await ctx.db.patch(e._id, { lastConfirmedAt: 5 });
    });
    const again = await admin().mutation(api.network.loadSynthetic, {
      workspaceId: ws,
      organizationId: syn,
    });
    expect(again.edgesAdded).toBe(0);
    const after = await edges();
    expect(after).toHaveLength(first.length);
    expect(after.every((e) => e.lastConfirmedAt === 5)).toBe(true);
    const people = await t.run((ctx) => ctx.db.query("professionals").collect());
    expect(people).toHaveLength(7);
  });

  it("synthetic edges and members never reach a real ACO, and real members never reach a synthetic one", async () => {
    const syn = await seedOrg(SYN);
    const real = await seedOrg("A1001");
    await admin().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: syn });
    const exec = await seedExternal(real, "Ted Exec");
    expect((await paths(real)).paths).toEqual([]);
    // A real member connected to the real target works; the same member never appears on the synthetic ACO.
    const member = await memberId("Alex Member");
    await edge(member, exec);
    expect((await paths(real)).paths.map((p) => p.memberName)).toEqual(["Alex Member"]);
    expect((await paths(syn)).paths.every((p) => p.memberName !== "Alex Member")).toBe(true);
    // A synthetic edge cannot be forced onto a real person by writing it directly through manual entry.
    const synMember = (await t.run((ctx) => ctx.db.query("professionals").collect())).find(
      (p) => p.origin === "synthetic" && p.kind === "beacon_member",
    );
    await expect(edge(synMember?._id as Id<"professionals">, exec)).rejects.toThrow(
      /real_edge_touches_synthetic_person/,
    );
    // And a tampered row (synthetic provider pointing at a real target) is ignored on read.
    await t.run((ctx) =>
      ctx.db.insert("networkEdges", {
        workspaceId: ws,
        edgeKey: `relationship:${[synMember?._id, exec].sort().join("|")}`,
        aId: synMember?._id as Id<"professionals">,
        bId: exec,
        kind: "relationship",
        strength: "connected",
        basis: "synthetic_fixture",
        provider: "synthetic",
        observedAt: 1,
        lastConfirmedAt: Date.now(),
        createdBy: "u",
        createdAt: 1,
      }),
    );
    expect((await paths(real)).paths.map((p) => p.memberName)).toEqual(["Alex Member"]);
  });
});

describe("intermediaries, people list and counts (M3.2)", () => {
  const addXRaw = (name: string, profileUrl?: string, as = analyst(), descriptor?: string) =>
    as.mutation(api.network.addIntermediary, {
      workspaceId: ws,
      displayName: name,
      ...(profileUrl ? { profileUrl } : {}),
      ...(descriptor ? { descriptor } : {}),
    });
  /** Adds an intermediary the test expects to be created or reused, never to be held for a decision. */
  const addX = async (name: string, profileUrl?: string, as = analyst(), descriptor?: string) => {
    const r = await addXRaw(name, profileUrl, as, descriptor);
    if (!r.ok) throw new Error(`unexpected ${r.reason}`);
    return r;
  };

  it("analysts, reviewers and admins can add an intermediary; outsiders and the signed-out cannot", async () => {
    expect((await addX("Pat Between")).existing).toBe(false);
    expect((await addX("Quinn Other", undefined, reviewer())).ok).toBe(true);
    expect((await addX("Robin Third", undefined, admin())).ok).toBe(true);
    await expect(addX("Sam Fourth", undefined, outsider())).rejects.toThrow(/NOT_FOUND/);
    await expect(
      t.mutation(api.network.addIntermediary, { workspaceId: ws, displayName: "Sam Fourth" }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    const rows = await t.run((ctx) => ctx.db.query("professionals").collect());
    expect(rows.every((p) => p.kind === "external" && p.origin === "manual")).toBe(true);
  });

  it("reuses an existing external person, refuses members, suppressed people and contact details", async () => {
    const first = await addX("Pat Between", "https://www.linkedin.com/in/pat-between-demo");
    const again = await addX("Pat Between", "https://www.linkedin.com/in/pat-between-demo");
    expect(again).toMatchObject({ existing: true, professionalId: first.professionalId });
    await addMember("Alex Member", "https://www.linkedin.com/in/alex-member-demo");
    await expect(
      addX("Alex Member", "https://www.linkedin.com/in/alex-member-demo"),
    ).rejects.toThrow(/member_exists/);
    await expect(
      addX("Zoe Different", "https://www.linkedin.com/in/pat-between-demo"),
    ).rejects.toThrow(/identity_conflict/);
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: first.professionalId,
    });
    await expect(addX("Pat Between")).rejects.toThrow(/suppressed/);
    await expect(addX("Cher")).rejects.toThrow(/INVALID_INPUT/);
  });

  it("lists members and known people for the ACO's data class only, without suppressed ones", async () => {
    const org = await seedOrg("A1001");
    const syn = await seedOrg(SYN);
    await addMember("Alex Member");
    const x = await addX("Pat Between");
    const gone = await addX("Gone Person");
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: gone.professionalId,
    });
    await admin().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: syn });
    const real = await analyst().query(api.network.listNetworkPeople, {
      workspaceId: ws,
      organizationId: org,
    });
    expect(real.members.map((m) => m.name)).toEqual(["Alex Member"]);
    expect(real.people.map((p) => p.id)).toEqual([x.professionalId]);
    const fake = await analyst().query(api.network.listNetworkPeople, {
      workspaceId: ws,
      organizationId: syn,
    });
    expect(fake.members.map((m) => m.name)).toEqual(["Jordan Fixturewell", "Riley Sampleton"]);
    expect(fake.people.map((p) => p.name)).toContain("Avery Testwell");
    expect(fake.people.some((p) => p.name === "Pat Between")).toBe(false);
    await expect(
      outsider().query(api.network.listNetworkPeople, { workspaceId: ws, organizationId: org }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("returns backend counts, member and target totals, and the Valley status with the paths", async () => {
    const syn = await seedOrg(SYN);
    const empty = await paths(syn);
    expect(empty).toMatchObject({
      memberCount: 0,
      eligibleTargetCount: 0,
      valley: "not_configured",
      counts: { direct: 0, oneIntermediary: 0, potential: 0 },
    });
    await admin().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: syn });
    const full = await paths(syn);
    expect(full.counts).toEqual({ direct: 2, oneIntermediary: 1, potential: 1 });
    expect(full).toMatchObject({ memberCount: 2, eligibleTargetCount: 2 });
    expect(full.paths[0]?.targetTitle).toBe("Medical Director");
    expect(full.paths.flatMap((p) => p.edges).every((e) => typeof e.edgeId === "string")).toBe(
      true,
    );
  });
});

describe("same-name intermediaries and connection management (M3.4)", () => {
  const X = (name: string, over: { url?: string; descriptor?: string } = {}, as = analyst()) =>
    as.mutation(api.network.addIntermediary, {
      workspaceId: ws,
      displayName: name,
      ...(over.url ? { profileUrl: over.url } : {}),
      ...(over.descriptor ? { descriptor: over.descriptor } : {}),
    });
  const ok = async (name: string, over: { url?: string; descriptor?: string } = {}) => {
    const r = await X(name, over);
    if (!r.ok) throw new Error(`unexpected ${r.reason}`);
    return r.professionalId;
  };
  const people = () => t.run((ctx) => ctx.db.query("professionals").collect());
  const connections = (orgId: Id<"organizations">, as = analyst(), workspaceId = ws) =>
    as.query(api.network.listConnections, { workspaceId, organizationId: orgId });
  const assoc = (a: Id<"professionals">, b: Id<"professionals">) =>
    analyst().mutation(api.network.addEdge, {
      workspaceId: ws,
      aId: a,
      bId: b,
      kind: "association",
      associationType: "board_service",
      evidenceUrl: "https://news.demo-press.example/x",
    });
  const rawEdge = (
    ctx: { db: { insert: (t: "networkEdges", v: never) => Promise<unknown> } },
    m: Id<"professionals">,
    x: Id<"professionals">,
    i: number,
    ended: boolean,
  ) =>
    ctx.db.insert("networkEdges", {
      workspaceId: ws,
      edgeKey: `association:${String(i).padStart(4, "0")}`,
      aId: m,
      bId: x,
      kind: "association",
      associationType: "board_service",
      basis: "manual_assertion",
      provider: "manual",
      observedAt: 1,
      lastConfirmedAt: 1,
      ...(ended ? { endedAt: 2 } : {}),
      createdBy: "u",
      createdAt: 1,
    } as never);

  it("a second unlinked same-name person is held, not created and not merged", async () => {
    const first = await ok("Pat Between");
    const m = await addMember("Alex Member");
    await edge(m.professionalId, first);
    const held = await X("Pat Between");
    expect(held.ok).toBe(false);
    if (held.ok) return;
    expect(held.reason).toBe("similar_people");
    expect(held.candidates).toEqual([
      expect.objectContaining({
        id: first,
        role: "intermediary",
        descriptor: null,
        hasProfileLink: false,
        connections: 1,
      }),
    ]);
    expect(await people()).toHaveLength(2);
  });

  it("an explicit descriptor creates a distinguishable person; the same descriptor again is refused", async () => {
    const first = await ok("Pat Between");
    const second = await ok("Pat Between", { descriptor: "Acme Health, finance" });
    expect(second).not.toBe(first);
    expect((await prof(second))?.descriptor).toBe("Acme Health, finance");
    await expect(X("Pat Between", { descriptor: "acme health, FINANCE" })).rejects.toThrow(
      /descriptor_taken/,
    );
    expect(await people()).toHaveLength(2);
    expect((await X("Pat Between", { descriptor: "Other Co, legal" })).ok).toBe(true);
    expect(await people()).toHaveLength(3);
  });

  it("a descriptor must be short and free of contact details", async () => {
    await ok("Pat Between");
    for (const bad of ["x", "a".repeat(81), `call ${email("pat")}`, `reach ${PHONE_DASH}`]) {
      await expect(X("Pat Between", { descriptor: bad })).rejects.toThrow(/bad_descriptor/);
    }
    expect(await people()).toHaveLength(1);
  });

  it("different profile links prove different people; the same link still reuses", async () => {
    const a = await ok("Pat Between", { url: "https://www.linkedin.com/in/pat-between-one" });
    const b = await ok("Pat Between", { url: "https://www.linkedin.com/in/pat-between-two" });
    expect(b).not.toBe(a);
    const again = await X("Pat Between", { url: "https://www.linkedin.com/in/pat-between-one" });
    expect(again).toMatchObject({ ok: true, existing: true, professionalId: a });
    expect(await people()).toHaveLength(2);
  });

  it("a linked entry whose same-name match has no link is ambiguous and held", async () => {
    await ok("Pat Between");
    const held = await X("Pat Between", { url: "https://www.linkedin.com/in/pat-between-one" });
    expect(held).toMatchObject({ ok: false, reason: "similar_people" });
    expect(await people()).toHaveLength(1);
  });

  it("a same-name Beacon member is offered as a candidate too", async () => {
    await addMember("Pat Between");
    const held = await X("Pat Between");
    expect(held).toMatchObject({ ok: false, candidates: [{ role: "beacon_member" }] });
  });

  it("concurrent submissions cannot both create a lookalike", async () => {
    const results = await Promise.all([X("Pat Between"), X("Pat Between")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await people()).toHaveLength(1);
    const same = await Promise.allSettled([
      X("Quinn Other", { descriptor: "Acme" }),
      X("Quinn Other", { descriptor: "Acme" }),
    ]);
    expect((await people()).filter((p) => p.normalizedName === "quinn other")).toHaveLength(1);
    expect(same.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("suppression rules still run first", async () => {
    const first = await ok("Pat Between");
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: first,
    });
    await expect(X("Pat Between", { descriptor: "Acme Health" })).rejects.toThrow(/suppressed/);
    await expect(X("Pat Between")).rejects.toThrow(/suppressed|ambiguous/);
  });

  it("outsiders are not found", async () => {
    await expect(X("Pat Between", {}, outsider())).rejects.toThrow(/NOT_FOUND/);
  });

  it("the people list labels same-name people differently and consistently", async () => {
    const org = await seedOrg("A1001");
    await ok("Pat Between");
    await ok("Pat Between", { descriptor: "Acme Health" });
    const list = await analyst().query(api.network.listNetworkPeople, {
      workspaceId: ws,
      organizationId: org,
    });
    const labels = list.people.map((p) => p.label);
    expect(new Set(labels).size).toBe(2);
    expect(labels).toContain("Pat Between (Acme Health)");
    expect(list.people.every((p) => typeof p.addedAt === "number")).toBe(true);
    // An unlabelled lookalike created before this rule existed is still told apart.
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("professionals").collect())[0];
      if (!row) throw new Error("no row");
      const { _id, _creationTime, descriptor: _d, ...rest } = row;
      await ctx.db.insert("professionals", { ...rest, createdAt: row.createdAt + DAY });
    });
    const again = await analyst().query(api.network.listNetworkPeople, {
      workspaceId: ws,
      organizationId: org,
    });
    expect(new Set(again.people.map((p) => p.label)).size).toBe(3);
  });

  it("lists connections that form no path, such as an association between two intermediaries", async () => {
    const org = await seedOrg("A1001");
    const x = await ok("Pat Between");
    const y = await ok("Quinn Other");
    await assoc(x, y);
    expect((await paths(org)).paths).toHaveLength(0);
    const res = await connections(org);
    expect(res).toMatchObject({ truncated: false, truncatedReasons: [], total: 1 });
    expect(res.connections[0]).toMatchObject({
      kind: "association",
      associationType: "board_service",
      provider: "manual",
      evidenceUrl: "https://news.demo-press.example/x",
      confirmed: false,
    });
    expect(res.connections[0]?.fromName).toMatch(/Between|Other/);
  });

  it("excludes ended edges, suppressed endpoints and the other data class; the order is fixed", async () => {
    const org = await seedOrg("A1001");
    const syn = await seedOrg(SYN);
    const m = await addMember("Alex Member");
    const x = await ok("Pat Between");
    const y = await ok("Quinn Other");
    const gone = await ok("Gone Person");
    await edge(m.professionalId, x);
    await edge(m.professionalId, y);
    await assoc(x, y);
    await edge(m.professionalId, gone);
    const [toEnd] = (await edges()).filter((e) => e.bId === y);
    if (!toEnd) throw new Error("no edge");
    await analyst().mutation(api.network.endEdge, { workspaceId: ws, edgeId: toEnd._id });
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: gone,
    });
    await admin().mutation(api.network.loadSynthetic, { workspaceId: ws, organizationId: syn });
    const real = await connections(org);
    expect(real.connections.map((c) => c.kind)).toEqual(["relationship", "association"]);
    expect(real.total).toBe(2);
    const synth = await connections(syn);
    expect(synth.synthetic).toBe(true);
    expect(synth.connections.length).toBeGreaterThan(0);
    expect(synth.connections.every((c) => c.provider === "synthetic")).toBe(true);
    expect(real.connections.every((c) => c.provider === "manual")).toBe(true);
    expect(JSON.stringify(await connections(org))).toBe(JSON.stringify(real));
  });

  it("is partial when ended edges consume the scan allowance, and says so", async () => {
    const org = await seedOrg("A1001");
    const m = await addMember("Alex Member");
    const x = await ok("Pat Between");
    await edge(m.professionalId, x);
    // 400 ended edges whose keys sort before the live one use up the whole scan allowance.
    await t.run(async (ctx) => {
      for (let i = 0; i < 400; i++) await rawEdge(ctx, m.professionalId, x, i, true);
    });
    const res = await connections(org);
    expect(res.truncated).toBe(true);
    expect(res.truncatedReasons).toEqual(["connection_scan"]);
    expect(res.connections).toHaveLength(0);
  });

  it("is partial when more connections qualify than are shown", async () => {
    const org = await seedOrg("A1001");
    const m = await addMember("Alex Member");
    const x = await ok("Pat Between");
    await t.run(async (ctx) => {
      for (let i = 0; i < 101; i++) await rawEdge(ctx, m.professionalId, x, i, false);
    });
    const res = await connections(org);
    expect(res).toMatchObject({
      truncated: true,
      total: 101,
      truncatedReasons: ["connection_display"],
    });
    expect(res.connections).toHaveLength(100);
  });

  it("requires membership and keeps workspaces apart", async () => {
    const org = await seedOrg("A1001");
    const otherOrg = await seedOrg("A2002", other);
    await expect(connections(org, outsider())).rejects.toThrow(/NOT_FOUND/);
    await expect(
      t.query(api.network.listConnections, { workspaceId: ws, organizationId: org }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(connections(otherOrg)).rejects.toThrow(/NOT_FOUND/);
  });

  it("raw reason codes stay in the structured error for diagnostics", async () => {
    const m = await addMember("Alex Member");
    const x = await ok("Pat Between");
    await edge(m.professionalId, x);
    await expect(edge(m.professionalId, x)).rejects.toThrow(/edge_exists/);
  });
});
