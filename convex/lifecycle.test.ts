/// <reference types="vite/client" />

import { beforeEach, describe, expect, it } from "vitest";
import { asUser, newTest, seedMember, seedWorkspace, type T } from "../tests/convexSupport";
import { api, internal } from "./_generated/api";
import type { Id, TableNames } from "./_generated/dataModel";

const SITE = "https://www.real-aco.example/leadership";
const JANE_KEY = "linkedin.com/in/jane-roe-demo";
const JANE_URL = "https://www.linkedin.com/in/jane-roe-demo";

let t: T;
let ws: Id<"workspaces">;
let other: Id<"workspaces">;
const admin = () => asUser(t, "admin1");
const analyst = () => asUser(t, "analyst1");
const reviewer = () => asUser(t, "reviewer1");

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
      name: `Real Test ACO ${externalId}`,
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

type Seeded = {
  id: Id<"professionals">;
  affiliations: Id<"affiliations">[];
  claims: Id<"evidenceClaims">[];
};

/** A person with an affiliation (and one evidence claim) at each of the given ACOs. */
async function seedPerson(
  name: string,
  orgs: Id<"organizations">[],
  opts: {
    workspaceId?: Id<"workspaces">;
    profileKey?: string;
    profileUrl?: string;
    kind?: "external" | "beacon_member";
    origin?: "manual" | "synthetic";
    employer?: string;
  } = {},
): Promise<Seeded> {
  const workspaceId = opts.workspaceId ?? ws;
  return t.run(async (ctx) => {
    const now = Date.now();
    const id = await ctx.db.insert("professionals", {
      workspaceId,
      displayName: name,
      normalizedName: name.toLowerCase(),
      ...(opts.profileKey ? { profileKey: opts.profileKey } : {}),
      ...(opts.profileUrl ? { profileUrl: opts.profileUrl } : {}),
      kind: opts.kind ?? "external",
      origin: opts.origin ?? "manual",
      createdBy: "u",
      createdAt: now,
      updatedAt: now,
    });
    const affiliations: Id<"affiliations">[] = [];
    const claims: Id<"evidenceClaims">[] = [];
    for (const org of orgs) {
      const aff = await ctx.db.insert("affiliations", {
        workspaceId,
        professionalId: id,
        targetOrganizationId: org,
        employerName: opts.employer ?? "Real Test ACO",
        employerNormalized: (opts.employer ?? "Real Test ACO").toLowerCase(),
        title: "Medical Director",
        roleCategory: "clinical",
        reviewState: "unreviewed",
        observedAt: now,
        origin: opts.origin ?? "manual",
      });
      affiliations.push(aff);
      claims.push(
        await ctx.db.insert("evidenceClaims", {
          workspaceId,
          affiliationId: aff,
          claimType: "responsibility",
          sourceKind: "first_party",
          url: SITE,
          domain: "www.real-aco.example",
          excerpt: `${name} leads clinical quality`,
          reviewerRationale: `Checked that ${name} is named on the page.`,
          verification: "verified",
          checkedAt: now,
        }),
      );
    }
    return { id, affiliations, claims };
  });
}

async function seedEdge(
  a: Id<"professionals">,
  b: Id<"professionals">,
  over: { ended?: boolean; workspaceId?: Id<"workspaces"> } = {},
) {
  return t.run((ctx) =>
    ctx.db.insert("networkEdges", {
      workspaceId: over.workspaceId ?? ws,
      edgeKey: `relationship:${[a, b].sort().join("|")}`,
      aId: a,
      bId: b,
      kind: "relationship",
      strength: "connected",
      basis: "manual_assertion",
      provider: "manual",
      note: "a recorded tie",
      observedAt: 1,
      lastConfirmedAt: 1,
      ...(over.ended ? { endedAt: 2 } : {}),
      createdBy: "u",
      createdAt: 1,
    }),
  );
}

const del = (id: Id<"professionals">, as = admin(), workspaceId = ws, reason = "provider_notice") =>
  as.mutation(api.lifecycle.deleteProfessional, {
    workspaceId,
    professionalId: id,
    reason: reason as "provider_notice",
  });
const table = <N extends TableNames>(name: N) => t.run((ctx) => ctx.db.query(name).collect());

beforeEach(async () => {
  t = newTest();
  ws = await seedWorkspace(t);
  other = await seedWorkspace(t, "Other workspace");
  await seedMember(t, ws, "admin1", ["admin"]);
  await seedMember(t, ws, "analyst1", ["analyst"]);
  await seedMember(t, ws, "reviewer1", ["reviewer"]);
  await seedMember(t, other, "otheradmin", ["admin"]);
});

describe("deleteProfessional: authorization and isolation", () => {
  it("is admin only: analysts, reviewers, outsiders and the signed-out cannot delete, and nothing changes", async () => {
    const org = await seedOrg("A1001");
    const p = await seedPerson("Jane Roe", [org]);
    await expect(del(p.id, analyst())).rejects.toThrow(/FORBIDDEN/);
    await expect(del(p.id, reviewer())).rejects.toThrow(/FORBIDDEN/);
    await expect(del(p.id, asUser(t, "outsider"))).rejects.toThrow(/NOT_FOUND/);
    await expect(
      t.mutation(api.lifecycle.deleteProfessional, {
        workspaceId: ws,
        professionalId: p.id,
        reason: "other",
      }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    expect(await table("professionals")).toHaveLength(1);
    expect(await table("evidenceClaims")).toHaveLength(1);
    expect(await table("suppressions")).toHaveLength(0);
  });

  it("another workspace's admin cannot delete this person, and deleting here never touches the other workspace", async () => {
    const org = await seedOrg("A1001");
    const orgOther = await seedOrg("A1001", other);
    const mine = await seedPerson("Jane Roe", [org], { profileKey: JANE_KEY });
    const theirs = await seedPerson("Jane Roe", [orgOther], {
      workspaceId: other,
      profileKey: JANE_KEY,
    });
    await expect(del(mine.id, asUser(t, "otheradmin"), other)).rejects.toThrow(/NOT_FOUND/);
    await expect(del(mine.id, admin(), other)).rejects.toThrow(/FORBIDDEN|NOT_FOUND/);
    expect(await table("professionals")).toHaveLength(2);
    await del(mine.id);
    const left = await table("professionals");
    expect(left.map((x) => x._id)).toEqual([theirs.id]);
    expect(await table("affiliations")).toHaveLength(1);
    expect(await table("evidenceClaims")).toHaveLength(1);
    // The suppression keys belong to this workspace only: the other workspace can still hold the same person.
    expect((await table("suppressions")).every((s) => s.workspaceId === ws)).toBe(true);
  });
});

describe("deleteProfessional: what is removed and what is kept", () => {
  it("removes the person, their affiliations, claims and every edge (either direction, active or ended), and nothing else", async () => {
    const orgA = await seedOrg("A1001");
    const orgB = await seedOrg("A2002");
    const jane = await seedPerson("Jane Roe", [orgA, orgB], {
      profileKey: JANE_KEY,
      profileUrl: JANE_URL,
    });
    const bystander = await seedPerson("Sam Bystander", [orgA]); // same ACO, unrelated
    const member = await seedPerson("Alex Member", [], { kind: "beacon_member" });
    const third = await seedPerson("Pat Third", [orgB]);
    await seedEdge(member.id, jane.id); // jane as b
    await seedEdge(jane.id, third.id); // jane as a
    await seedEdge(jane.id, bystander.id, { ended: true }); // ended history
    const unrelated = await seedEdge(member.id, third.id);

    const res = await del(jane.id);
    expect(res).toMatchObject({ ok: true, deleted: true, affiliations: 2, claims: 2, edges: 3 });

    expect((await table("professionals")).map((p) => p._id).sort()).toEqual(
      [bystander.id, member.id, third.id].sort(),
    );
    expect((await table("networkEdges")).map((e) => e._id)).toEqual([unrelated]);
    expect((await table("affiliations")).map((a) => a._id).sort()).toEqual(
      [...bystander.affiliations, ...third.affiliations].sort(),
    );
    expect((await table("evidenceClaims")).map((c) => c._id).sort()).toEqual(
      [...bystander.claims, ...third.claims].sort(),
    );

    // No orphans: every remaining reference resolves.
    const ids = new Set((await table("professionals")).map((p) => p._id as string));
    for (const e of await table("networkEdges"))
      expect(ids.has(e.aId) && ids.has(e.bId)).toBe(true);
    const affIds = new Set((await table("affiliations")).map((a) => a._id as string));
    for (const a of await table("affiliations")) expect(ids.has(a.professionalId)).toBe(true);
    for (const c of await table("evidenceClaims")) expect(affIds.has(c.affiliationId)).toBe(true);
  });

  it("keeps only hashed suppression keys and an audit record without a name, link or evidence text", async () => {
    const orgA = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [orgA], {
      profileKey: JANE_KEY,
      profileUrl: JANE_URL,
    });
    await del(jane.id, admin(), ws, "subject_request");
    const kinds = (await table("suppressions")).map((s) => s.keyKind).sort();
    expect(kinds).toEqual(["name_employer", "name_keyed", "name_target", "profile"]);
    const dump = JSON.stringify({
      professionals: await table("professionals"),
      affiliations: await table("affiliations"),
      claims: await table("evidenceClaims"),
      edges: await table("networkEdges"),
      suppressions: await table("suppressions"),
      audit: await table("auditEvents"),
    }).toLowerCase();
    for (const secret of [
      "jane",
      "roe",
      "jane-roe-demo",
      "leads clinical quality",
      "named on the page",
    ]) {
      expect(dump, secret).not.toContain(secret);
    }
    const events = (await table("auditEvents")).filter((e) => e.action === "professional.deleted");
    expect(events).toHaveLength(1);
    expect(events[0]?.details).toBe(
      "reason=subject_request;affiliations=1;claims=1;edges=0;unlinked=0",
    );
    expect(events[0]?.resource).toBe(String(jane.id));
    expect((await table("suppressions"))[0]?.reason).toBe("deleted:subject_request");
  });

  it("deleting a Beacon member removes their edges; deleting a synthetic person keeps no suppression keys", async () => {
    const org = await seedOrg("A1001");
    const m = await seedPerson("Alex Member", [], {
      kind: "beacon_member",
      profileKey: "linkedin.com/in/alex-demo",
    });
    const x = await seedPerson("Pat Third", [org]);
    await seedEdge(m.id, x.id);
    expect(await del(m.id)).toMatchObject({ deleted: true, edges: 1 });
    expect(await table("networkEdges")).toHaveLength(0);
    expect((await table("professionals")).map((p) => p._id)).toEqual([x.id]);
    const syn = await seedPerson("Riley Sampleton", [], { origin: "synthetic" });
    const before = (await table("suppressions")).length;
    await del(syn.id);
    expect((await table("suppressions")).length).toBe(before);
  });

  it("clears another person's possible-duplicate pointer instead of leaving it dangling", async () => {
    const org = await seedOrg("A1001");
    const a = await seedPerson("Jane Roe", [org], { profileKey: JANE_KEY });
    const b = await seedPerson("Zoe Different", [org], { profileKey: JANE_KEY });
    await t.run((ctx) => ctx.db.patch(b.id, { identityConflictOf: a.id }));
    const res = await del(a.id);
    expect(res.deleted).toBe(true);
    const survivor = await t.run((ctx) => ctx.db.get(b.id));
    expect(survivor).not.toBeNull();
    expect(survivor?.identityConflictOf).toBeUndefined();
    const audit = (await table("auditEvents")).find((e) => e.action === "professional.deleted");
    expect(audit?.details).toContain("unlinked=1");
  });
});

describe("deleteProfessional: idempotence and atomicity", () => {
  it("a repeated delete succeeds, changes nothing and does not duplicate keys or audit", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org], { profileKey: JANE_KEY });
    await del(jane.id);
    const keys = (await table("suppressions")).length;
    const again = await del(jane.id);
    expect(again).toMatchObject({ ok: true, deleted: false, edges: 0 });
    expect((await table("suppressions")).length).toBe(keys);
    expect(
      (await table("auditEvents")).filter((e) => e.action === "professional.deleted"),
    ).toHaveLength(1);
    // The repeat is still admin only.
    await expect(del(jane.id, analyst())).rejects.toThrow(/FORBIDDEN/);
  });

  it("refuses a person with too many dependents whole, leaving every record untouched", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org]);
    await t.run(async (ctx) => {
      for (let i = 0; i < 2001; i++) {
        const o = await ctx.db.insert("professionals", {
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
          edgeKey: `relationship:${[o, jane.id].sort().join("|")}`,
          aId: o,
          bId: jane.id,
          kind: "relationship",
          strength: "connected",
          basis: "manual_assertion",
          provider: "manual",
          observedAt: 1,
          lastConfirmedAt: 1,
          createdBy: "u",
          createdAt: 1,
        });
      }
    });
    await expect(del(jane.id)).rejects.toThrow(/too_many_dependents/);
    expect(await t.run((ctx) => ctx.db.get(jane.id))).not.toBeNull();
    expect(await table("evidenceClaims")).toHaveLength(1);
    expect(await table("suppressions")).toHaveLength(0);
    expect((await table("networkEdges")).length).toBe(2001);
    expect(
      (await table("auditEvents")).filter((e) => e.action === "professional.deleted"),
    ).toHaveLength(0);
  });
});

describe("a deleted or suppressed identity cannot be recreated by discovery", () => {
  const run = (org: Id<"organizations">, key: string) =>
    t.run((ctx) =>
      ctx.db.insert("leadershipRuns", {
        workspaceId: ws,
        organizationId: org,
        batchKey: `b-${key}`,
        requestKey: `r-${key}`,
        provider: "sixtyfour_company_intelligence",
        status: "running",
        reservedTenths: 0,
        creditTenths: 0,
        startedBy: "u",
        startedAt: 1,
      }),
    );
  const lead = (over: Record<string, unknown> = {}) => ({
    name: "Jane Roe",
    title: "Medical Director",
    organization: "Real Test ACO",
    sourceUrls: [SITE],
    ...over,
  });
  const record = (runId: Id<"leadershipRuns">, leads: unknown[]) =>
    t.mutation(internal.leadership.recordResult, {
      runId,
      jobId: "j",
      creditTenths: 0,
      rejectedLeads: 0,
      leads,
      claims: leads.map((_, leadIndex) => ({
        leadIndex,
        claimType: "responsibility",
        url: SITE,
        excerpt: "named on the page",
        verification: "verified",
        checkedAt: Date.now(),
      })),
    } as never);
  const people = () => table("professionals");

  it("rejects the same person by profile link, by name and employer, and by name at the same ACO under other employer text", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org], {
      profileKey: JANE_KEY,
      profileUrl: JANE_URL,
    });
    await del(jane.id);
    expect(await people()).toHaveLength(0);

    await record(await run(org, "1"), [lead({ name: "Jane Q Roe", profileUrl: JANE_URL })]); // profile key
    expect(await people()).toHaveLength(0);
    await record(await run(org, "2"), [lead()]); // name + employer
    expect(await people()).toHaveLength(0);
    await record(await run(org, "3"), [lead({ organization: "A Different Employer Name" })]); // name + target ACO
    expect(await people()).toHaveLength(0);
    expect(await table("affiliations")).toHaveLength(0);
    expect(await table("evidenceClaims")).toHaveLength(0);

    // Someone else is not affected, and the same name at another ACO is a different person (not blocked here).
    await record(await run(org, "4"), [lead({ name: "Maria Santos" })]);
    expect((await people()).map((p) => p.displayName)).toEqual(["Maria Santos"]);
  });

  it("a result already in flight when the person is deleted is rejected at the persistence boundary", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org], { profileKey: JANE_KEY });
    const inFlight = await run(org, "inflight"); // started before the delete
    await del(jane.id);
    await record(inFlight, [lead({ profileUrl: JANE_URL })]);
    expect(await people()).toHaveLength(0);
    expect(await table("affiliations")).toHaveLength(0);
  });

  it("racing a delete against a persisting result never leaves a recreated or half-deleted person", async () => {
    const org = await seedOrg("A1001");
    for (let i = 0; i < 6; i++) {
      const name = `Race${String.fromCharCode(65 + i)} Person`;
      const person = await seedPerson(name, [org], {
        profileKey: `linkedin.com/in/race-${i}-demo`,
      });
      const runId = await run(org, `race-${i}`);
      await Promise.all([
        del(person.id),
        record(runId, [lead({ name, profileUrl: `https://www.linkedin.com/in/race-${i}-demo` })]),
      ]);
      // Either order: the person is gone and nothing of theirs survives.
      expect((await people()).filter((p) => p.displayName === name)).toHaveLength(0);
    }
    const ids = new Set((await people()).map((p) => p._id as string));
    for (const a of await table("affiliations")) expect(ids.has(a.professionalId)).toBe(true);
    const affIds = new Set((await table("affiliations")).map((a) => a._id as string));
    for (const c of await table("evidenceClaims")) expect(affIds.has(c.affiliationId)).toBe(true);
  });

  it("plain suppression now records the same name and ACO key, so it also survives a later deletion", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org]);
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: jane.id,
    });
    expect((await table("suppressions")).map((s) => s.keyKind).sort()).toEqual([
      "name_employer",
      "name_target",
      "name_unkeyed",
    ]);
    await del(jane.id);
    await record(await run(org, "after"), [lead({ organization: "Another Employer" })]);
    expect(await people()).toHaveLength(0);
  });
});

describe("manual entry cannot bypass suppression or deletion, and does not block unrelated same-name people", () => {
  const member = (name: string, profileUrl?: string) =>
    admin().mutation(api.network.addBeaconMember, {
      workspaceId: ws,
      displayName: name,
      ...(profileUrl ? { profileUrl } : {}),
    });
  const intermediary = async (name: string, profileUrl?: string) => {
    const r = await analyst().mutation(api.network.addIntermediary, {
      workspaceId: ws,
      displayName: name,
      ...(profileUrl ? { profileUrl } : {}),
    });
    if (!r.ok) throw new Error(`unexpected ${r.reason}`);
    return r;
  };
  const OTHER_URL = "https://www.linkedin.com/in/jane-roe-someone-else";
  const AMBIGUOUS = /ambiguous_suppressed/;

  it("a deleted person who had no profile link: the same name is refused with or without a link", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org]); // no profile key
    await del(jane.id);
    await expect(member("Jane Roe")).rejects.toThrow(AMBIGUOUS);
    await expect(intermediary("Jane Roe")).rejects.toThrow(AMBIGUOUS);
    await expect(member("Jane Roe", OTHER_URL)).rejects.toThrow(AMBIGUOUS);
    expect(await table("professionals")).toHaveLength(0);
  });

  it("a deleted person who had a link: no link is ambiguous, the same link is suppressed, a different link is an unrelated person", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org], {
      profileKey: JANE_KEY,
      profileUrl: JANE_URL,
    });
    await del(jane.id);
    await expect(member("Jane Roe")).rejects.toThrow(AMBIGUOUS);
    await expect(intermediary("Jane Roe")).rejects.toThrow(AMBIGUOUS);
    await expect(member("Jane Roe", JANE_URL)).rejects.toThrow(/suppressed/);
    await expect(intermediary("Jane Roe", JANE_URL)).rejects.toThrow(/suppressed/);
    const ok = await intermediary("Jane Roe", OTHER_URL);
    expect(ok).toMatchObject({ ok: true, existing: false });
    expect((await table("professionals")).map((p) => p.profileKey)).toEqual([
      "linkedin.com/in/jane-roe-someone-else",
    ]);
  });

  it("a suppressed (not deleted) person is screened the same way", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org], { profileKey: JANE_KEY });
    await admin().mutation(api.leadership.suppressProfessional, {
      workspaceId: ws,
      professionalId: jane.id,
    });
    await expect(member("Jane Roe")).rejects.toThrow(AMBIGUOUS);
    await expect(member("Jane Roe", JANE_URL)).rejects.toThrow(/suppressed/);
    expect((await member("Jane Roe", OTHER_URL)).ok).toBe(true);
  });

  it("unrelated names and people are not affected, and the same name is not blocked by a different deletion", async () => {
    const org = await seedOrg("A1001");
    const jane = await seedPerson("Jane Roe", [org], { profileKey: JANE_KEY });
    await del(jane.id);
    expect((await member("Maria Santos")).ok).toBe(true);
    expect((await intermediary("Jane Rowe")).ok).toBe(true); // a different name
    // A different workspace never inherits this workspace's keys.
    const res = await asUser(t, "otheradmin").mutation(api.network.addBeaconMember, {
      workspaceId: other,
      displayName: "Jane Roe",
    });
    expect(res.ok).toBe(true);
  });

  it("discovery is not widened: a same-name lead at a different ACO is still accepted after a deletion", async () => {
    const orgA = await seedOrg("A1001");
    const orgB = await seedOrg("A2002");
    const jane = await seedPerson("Jane Roe", [orgA]);
    await del(jane.id);
    const runId = await t.run((ctx) =>
      ctx.db.insert("leadershipRuns", {
        workspaceId: ws,
        organizationId: orgB,
        batchKey: "b-x",
        requestKey: "r-x",
        provider: "sixtyfour_company_intelligence",
        status: "running",
        reservedTenths: 0,
        creditTenths: 0,
        startedBy: "u",
        startedAt: 1,
      }),
    );
    await t.mutation(internal.leadership.recordResult, {
      runId,
      jobId: "j",
      creditTenths: 0,
      rejectedLeads: 0,
      leads: [
        {
          name: "Jane Roe",
          title: "Medical Director",
          organization: "Another ACO",
          sourceUrls: [SITE],
        },
      ],
      claims: [],
    } as never);
    expect((await table("professionals")).map((p) => p.displayName)).toEqual(["Jane Roe"]);
  });

  it("an intermediary can be deleted through the same operation: admin only, edges removed, keys kept", async () => {
    const m = await member("Alex Member");
    const x = await intermediary("Pat Between", "https://www.linkedin.com/in/pat-between-demo");
    await analyst().mutation(api.network.addEdge, {
      workspaceId: ws,
      aId: m.professionalId,
      bId: x.professionalId,
      kind: "relationship",
      strength: "connected",
    });
    const listed = await analyst().query(api.network.listNetworkPeople, {
      workspaceId: ws,
      organizationId: await seedOrg("A1001"),
    });
    expect(listed.people.find((p) => p.id === x.professionalId)?.intermediary).toBe(true);
    await expect(del(x.professionalId, analyst())).rejects.toThrow(/FORBIDDEN/);
    expect(await del(x.professionalId)).toMatchObject({ deleted: true, edges: 1 });
    expect(await table("networkEdges")).toHaveLength(0);
    expect((await table("professionals")).map((p) => p._id)).toEqual([m.professionalId]);
    await expect(
      intermediary("Pat Between", "https://www.linkedin.com/in/pat-between-demo"),
    ).rejects.toThrow(/suppressed/);
  });

  it("a discovered prospect is not listed as an intermediary", async () => {
    const org = await seedOrg("A1001");
    await seedPerson("Jane Roe", [org]);
    const listed = await analyst().query(api.network.listNetworkPeople, {
      workspaceId: ws,
      organizationId: org,
    });
    expect(listed.people.map((p) => p.intermediary)).toEqual([false]);
  });
});
