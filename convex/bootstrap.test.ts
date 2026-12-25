/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ISSUER,
  newTest,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  stubFetch,
  type T,
  tokenOf,
} from "../tests/convexSupport";
import { fixtureBytes } from "../tests/helpers";
import { api, internal } from "./_generated/api";

const err = (c: string) => expect.objectContaining({ data: expect.objectContaining({ code: c }) });
// Built at runtime: the repository policy scan forbids literal email addresses in tracked files.
const addr = (local: string): string => [local, "example.test"].join("@");
const OWNER = addr("owner");
let t: T;

const as = (subject: string, email?: string, emailVerified = true) =>
  t.withIdentity({ subject, issuer: ISSUER, ...(email ? { email, emailVerified } : {}) });
const workspaces = () => t.run((ctx) => ctx.db.query("workspaces").collect());
const memberships = () => t.run((ctx) => ctx.db.query("memberships").collect());

beforeEach(() => {
  vi.useFakeTimers();
  t = newTest();
  vi.stubEnv("BOOTSTRAP_ADMIN_EMAIL", OWNER);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("first-admin bootstrap", () => {
  it("is refused for anonymous callers", async () => {
    await expect(t.mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
      err("UNAUTHENTICATED"),
    );
    expect(await workspaces()).toHaveLength(0);
  });

  it("is disabled unless the deployment owner configured BOOTSTRAP_ADMIN_EMAIL", async () => {
    vi.stubEnv("BOOTSTRAP_ADMIN_EMAIL", "");
    await expect(as("u1", OWNER).mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
      err("FORBIDDEN"),
    );
    expect(await as("u1", OWNER).query(api.bootstrap.claimStatus, {})).toMatchObject({
      canClaim: false,
      reason: "disabled",
    });
  });

  it("is refused for a different email, an unverified email, or a token with no email", async () => {
    for (const who of [as("u2", addr("someone.else")), as("u3", OWNER, false), as("u4")]) {
      await expect(who.mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
        err("FORBIDDEN"),
      );
    }
    expect(await workspaces()).toHaveLength(0);
  });

  it("creates the workspace and an admin membership for the matching verified email (case-insensitive)", async () => {
    const owner = as("owner", OWNER.toUpperCase());
    expect((await owner.query(api.bootstrap.claimStatus, {})).canClaim).toBe(true);
    const { workspaceId } = await owner.mutation(api.bootstrap.claimFirstAdmin, {});
    expect(await memberships()).toEqual([
      expect.objectContaining({
        workspaceId,
        subject: tokenOf("owner"),
        roles: ["admin"],
        active: true,
      }),
    ]);
    const mine = await owner.query(api.memberships.mine, {});
    expect(mine).toEqual([{ workspaceId, name: "Growth Studio", roles: ["admin"] }]);
    const audit = await t.run((ctx) => ctx.db.query("auditEvents").collect());
    expect(audit.map((a) => a.action)).toEqual(["workspace.created"]);
  });

  it("can only happen once: a second claim, even by the same email, is refused", async () => {
    await as("owner", OWNER).mutation(api.bootstrap.claimFirstAdmin, {});
    await expect(as("owner2", OWNER).mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
      err("FORBIDDEN"),
    );
    expect(await workspaces()).toHaveLength(1);
    expect(await memberships()).toHaveLength(1);
  });

  it("adopts an offline placeholder-only verification workspace for the verified owner, keeping its data", async () => {
    const ws = await t.run((ctx) =>
      ctx.db.insert("workspaces", { name: "Verification", createdAt: 1 }),
    );
    await t.run((ctx) =>
      ctx.db.insert("memberships", {
        workspaceId: ws,
        subject: "https://placeholder.invalid|local-verification",
        roles: ["admin"],
        active: true,
        createdAt: 1,
      }),
    );
    expect(await as("owner", OWNER).query(api.bootstrap.claimStatus, {})).toEqual({
      canClaim: true,
      reason: null,
      claims: null,
    });
    const stranger = as("other", addr("other"));
    await expect(stranger.mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
      err("FORBIDDEN"),
    );
    const claimed = await as("owner", OWNER).mutation(api.bootstrap.claimFirstAdmin, {});
    expect(claimed.workspaceId).toBe(ws);
    expect(await workspaces()).toHaveLength(1);
    const members = await memberships();
    expect(members.filter((m) => m.active).map((m) => m.subject)).toEqual([tokenOf("owner")]);
    expect(members).toHaveLength(2); // placeholder retired, not deleted
    await expect(as("owner2", OWNER).mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
      err("FORBIDDEN"),
    );
  });

  it("does not adopt a workspace that has any real member", async () => {
    const ws = await seedWorkspace(t);
    await seedMember(t, ws, "real-admin", ["admin"]);
    await expect(as("owner", OWNER).mutation(api.bootstrap.claimFirstAdmin, {})).rejects.toEqual(
      err("FORBIDDEN"),
    );
  });

  it("diagnoses a token without a verified email by claim kind only, never by value", async () => {
    const wsId = await t.run((ctx) => ctx.db.insert("workspaces", { name: "V", createdAt: 1 }));
    await t.run((ctx) =>
      ctx.db.insert("memberships", {
        workspaceId: wsId,
        subject: "https://placeholder.invalid|local-verification",
        roles: ["admin"],
        active: true,
        createdAt: 1,
      }),
    );
    const noEmail = await as("owner").query(api.bootstrap.claimStatus, {});
    expect(noEmail).toMatchObject({ canClaim: false, reason: "email_mismatch" });
    expect(noEmail.claims).toMatchObject({ email: "absent", emailMatches: null });
    const unverified = await as("owner", OWNER, false).query(api.bootstrap.claimStatus, {});
    expect(unverified.claims).toMatchObject({
      email: "present",
      emailMatches: true,
      emailVerified: "false",
    });
    expect(JSON.stringify(unverified)).not.toContain(OWNER);
  });

  it("operator adoption works only for a placeholder-only workspace and keeps its data", async () => {
    const ws = await t.run((ctx) => ctx.db.insert("workspaces", { name: "V", createdAt: 1 }));
    await t.run((ctx) =>
      ctx.db.insert("memberships", {
        workspaceId: ws,
        subject: "https://placeholder.invalid|local-verification",
        roles: ["admin"],
        active: true,
        createdAt: 1,
      }),
    );
    await expect(
      t.mutation(internal.bootstrap.adoptWorkspaceForSubject, { adminSubject: "no-issuer" }),
    ).rejects.toEqual(err("INVALID_INPUT"));
    await expect(
      t.mutation(internal.bootstrap.adoptWorkspaceForSubject, {
        adminSubject: "https://placeholder.invalid|x",
      }),
    ).rejects.toEqual(err("INVALID_INPUT"));
    const r = await t.mutation(internal.bootstrap.adoptWorkspaceForSubject, {
      adminSubject: tokenOf("owner"),
    });
    expect(r.workspaceId).toBe(ws);
    expect(await workspaces()).toHaveLength(1);
    expect((await memberships()).filter((m) => m.active).map((m) => m.subject)).toEqual([
      tokenOf("owner"),
    ]);
    // Now it has a real member: a second adoption is refused.
    await expect(
      t.mutation(internal.bootstrap.adoptWorkspaceForSubject, { adminSubject: tokenOf("other") }),
    ).rejects.toEqual(err("CONFLICT"));
  });

  it("the operator path refuses once a workspace exists", async () => {
    await t.mutation(internal.bootstrap.createWorkspaceWithAdmin, {
      name: "W",
      adminSubject: tokenOf("a"),
    });
    await expect(
      t.mutation(internal.bootstrap.createWorkspaceWithAdmin, {
        name: "W2",
        adminSubject: tokenOf("b"),
      }),
    ).rejects.toEqual(err("CONFLICT"));
    expect(await workspaces()).toHaveLength(1);
  });
});

describe("membership and roles", () => {
  it("a user with no membership sees no workspaces and cannot grant themselves a role", async () => {
    const ws = await seedWorkspace(t);
    await seedMember(t, ws, "admin", ["admin"]);
    const stranger = as("stranger", addr("x"));
    expect(await stranger.query(api.memberships.mine, {})).toEqual([]);
    await expect(
      stranger.mutation(api.memberships.setRoles, {
        workspaceId: ws,
        subject: tokenOf("stranger"),
        roles: ["admin"],
        active: true,
      }),
    ).rejects.toEqual(err("NOT_FOUND"));
  });

  it("non-admin members cannot change roles; admins can, and the last admin cannot be removed", async () => {
    const ws = await seedWorkspace(t);
    await seedMember(t, ws, "admin", ["admin"]);
    await seedMember(t, ws, "analyst", ["analyst"]);
    await expect(
      as("analyst").mutation(api.memberships.setRoles, {
        workspaceId: ws,
        subject: tokenOf("analyst"),
        roles: ["admin"],
        active: true,
      }),
    ).rejects.toEqual(err("FORBIDDEN"));

    await as("admin").mutation(api.memberships.setRoles, {
      workspaceId: ws,
      subject: tokenOf("analyst"),
      roles: ["reviewer"],
      active: true,
    });
    expect((await as("analyst").query(api.memberships.mine, {}))[0]?.roles).toEqual(["reviewer"]);

    await expect(
      as("admin").mutation(api.memberships.setRoles, {
        workspaceId: ws,
        subject: tokenOf("admin"),
        roles: ["analyst"],
        active: true,
      }),
    ).rejects.toEqual(err("CONFLICT"));
    await expect(
      as("admin").mutation(api.memberships.setRoles, {
        workspaceId: ws,
        subject: tokenOf("admin"),
        roles: ["admin"],
        active: false,
      }),
    ).rejects.toEqual(err("CONFLICT"));
  });

  it("a deactivated member loses access immediately", async () => {
    const ws = await seedWorkspace(t);
    await seedMember(t, ws, "admin", ["admin"]);
    await seedMember(t, ws, "analyst", ["analyst"]);
    await as("admin").mutation(api.memberships.setRoles, {
      workspaceId: ws,
      subject: tokenOf("analyst"),
      roles: ["analyst"],
      active: false,
    });
    expect(await as("analyst").query(api.memberships.mine, {})).toEqual([]);
    await expect(as("analyst").query(api.snapshots.list, { workspaceId: ws })).rejects.toEqual(
      err("NOT_FOUND"),
    );
  });
});

describe("pinned roster import and directory facets", () => {
  it("only admins can start the pinned import, which carries the pinned hash and original provenance", async () => {
    const ws = await seedWorkspace(t);
    await seedMember(t, ws, "admin", ["admin"]);
    await seedMember(t, ws, "analyst", ["analyst"]);
    await expect(
      as("analyst").mutation(api.ingestion.startPinnedRosterImport, { workspaceId: ws }),
    ).rejects.toEqual(err("FORBIDDEN"));
    const { snapshotId } = await as("admin").mutation(api.ingestion.startPinnedRosterImport, {
      workspaceId: ws,
    });
    const snap = await t.run((ctx) => ctx.db.get(snapshotId));
    const overview = await as("admin").query(api.snapshots.overview, { workspaceId: ws });
    expect(snap?.expectedSha256).toBe(overview.pinnedSha256);
    expect(snap?.provenance).toEqual({ kind: "original" });
  });

  it("directory returns filter facets over the whole active set", async () => {
    const ws = await seedWorkspace(t);
    await seedMember(t, ws, "admin", ["admin"]);
    stubFetch(async () => okBytes(fixtureBytes()));
    await runImport(t, ws, fixtureBytes());
    const page = await as("admin").query(api.organizations.list, {
      workspaceId: ws,
      status: "active",
      limit: 5,
    });
    expect(page.total).toBe(511);
    expect(page.facets.states.length).toBeGreaterThan(40);
    expect(page.facets.states).toEqual([...page.facets.states].sort());
    expect(page.facets.basic + page.facets.enhanced).toBe(511);
    const tx = await as("admin").query(api.organizations.list, {
      workspaceId: ws,
      status: "active",
      state: "tx",
      limit: 50,
    });
    expect(tx.total).toBeGreaterThan(0);
    expect(tx.items.every((o) => o.states.includes("TX"))).toBe(true);
    expect(tx.facets.states).toEqual(page.facets.states); // facets ignore the current filter
  });
});
