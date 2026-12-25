/// <reference types="vite/client" />

import { beforeEach, describe, expect, it } from "vitest";
import { email, PHONE_DASH } from "../tests/contactSamples";
import { asUser, newTest, seedMember, seedWorkspace, type T } from "../tests/convexSupport";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { NOTE_MAX, NOTES_PER_ACCOUNT_MAX } from "./notes";

let t: T;
let ws: Id<"workspaces">;
let other: Id<"workspaces">;
let org: Id<"organizations">;
let otherOrg: Id<"organizations">;

const as = (s: string) => asUser(t, s);
const list = (s = "admin1", organizationId = org, workspaceId = ws) =>
  as(s).query(api.notes.list, { workspaceId, organizationId });
const add = (body: string, s = "admin1", organizationId = org, workspaceId = ws) =>
  as(s).mutation(api.notes.add, { workspaceId, organizationId, body });

async function seedOrg(workspaceId: Id<"workspaces">, externalId: string) {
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

beforeEach(async () => {
  t = newTest();
  ws = await seedWorkspace(t);
  other = await seedWorkspace(t, "Other workspace");
  await seedMember(t, ws, "admin1", ["admin"]);
  await seedMember(t, ws, "analyst1", ["analyst"]);
  await seedMember(t, ws, "analyst2", ["analyst"]);
  await seedMember(t, ws, "reviewer1", ["reviewer"]);
  await seedMember(t, other, "otheradmin", ["admin"]);
  org = await seedOrg(ws, "A0001");
  otherOrg = await seedOrg(other, "A0002");
});

describe("account notes (M4.4)", () => {
  it("creates, edits and deletes a note; the author and timestamps are kept", async () => {
    const { id } = await add(
      "  Prefers a phased rollout; partner with a regional hospital.  ",
      "analyst1",
    );
    let r = await list("analyst1");
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toMatchObject({
      body: "Prefers a phased rollout; partner with a regional hospital.",
      mine: true,
      canChange: true,
    });
    expect(r.notes[0]?.createdAt).toBe(r.notes[0]?.updatedAt);
    await as("analyst1").mutation(api.notes.update, {
      workspaceId: ws,
      noteId: id,
      body: "Phased rollout confirmed on a call.",
    });
    r = await list("analyst1");
    expect(r.notes[0]?.body).toBe("Phased rollout confirmed on a call.");
    expect(r.notes[0]?.updatedAt).toBeGreaterThanOrEqual(r.notes[0]?.createdAt ?? 0);
    await as("analyst1").mutation(api.notes.remove, { workspaceId: ws, noteId: id });
    expect((await list("analyst1")).notes).toHaveLength(0);
  });

  it("validates server-side: empty, too long, and contact details are refused", async () => {
    await expect(add("   ")).rejects.toThrow(/INVALID_INPUT/);
    await expect(add("x".repeat(NOTE_MAX + 1))).rejects.toThrow(/INVALID_INPUT/);
    expect((await add("x".repeat(NOTE_MAX))).id).toBeTruthy();
    await expect(add(`Call ${email("someone", "example.test")}`)).rejects.toThrow(/INVALID_INPUT/);
    await expect(add(`Call ${PHONE_DASH}`)).rejects.toThrow(/INVALID_INPUT/);
    await expect(
      as("admin1").mutation(api.notes.update, {
        workspaceId: ws,
        noteId: (await list()).notes[0]?.id as Id<"accountNotes">,
        body: "",
      }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });

  it("caps notes per account", async () => {
    for (let i = 0; i < NOTES_PER_ACCOUNT_MAX; i++) await add(`note ${i}`);
    await expect(add("one too many")).rejects.toThrow(/INVALID_INPUT/);
  });

  it("only existing accounts of the workspace accept notes; workspaces are isolated", async () => {
    await expect(add("x", "admin1", otherOrg)).rejects.toThrow(/NOT_FOUND/);
    await expect(add("x", "otheradmin", org, other)).rejects.toThrow(/NOT_FOUND/);
    await expect(add("x", "otheradmin", org, ws)).rejects.toThrow(/NOT_FOUND/);
    const { id } = await add("private to workspace one");
    await expect(list("otheradmin", org, other)).rejects.toThrow(/NOT_FOUND/);
    await expect(list("otheradmin", org, ws)).rejects.toThrow(/NOT_FOUND/);
    await expect(
      as("otheradmin").mutation(api.notes.update, { workspaceId: other, noteId: id, body: "x" }),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      as("otheradmin").mutation(api.notes.remove, { workspaceId: other, noteId: id }),
    ).rejects.toThrow(/NOT_FOUND/);
    expect((await list("admin1")).notes).toHaveLength(1);
  });

  it("roles: admin and analyst write; reviewers and the signed-out cannot; members can read", async () => {
    await expect(add("x", "reviewer1")).rejects.toThrow(/FORBIDDEN/);
    await expect(
      t.mutation(api.notes.add, { workspaceId: ws, organizationId: org, body: "x" }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await add("from analyst", "analyst1");
    const r = await list("reviewer1");
    expect(r.canAdd).toBe(false);
    expect(r.notes[0]).toMatchObject({ canChange: false, mine: false });
  });

  it("edit and delete: the author or an admin only", async () => {
    const { id } = await add("mine", "analyst1");
    await expect(
      as("analyst2").mutation(api.notes.update, { workspaceId: ws, noteId: id, body: "hijack" }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      as("analyst2").mutation(api.notes.remove, { workspaceId: ws, noteId: id }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      as("reviewer1").mutation(api.notes.remove, { workspaceId: ws, noteId: id }),
    ).rejects.toThrow(/FORBIDDEN/);
    await as("admin1").mutation(api.notes.update, {
      workspaceId: ws,
      noteId: id,
      body: "admin edit",
    });
    expect((await list("analyst2")).notes[0]).toMatchObject({
      body: "admin edit",
      canChange: false,
    });
    await as("admin1").mutation(api.notes.remove, { workspaceId: ws, noteId: id });
    expect((await list()).notes).toHaveLength(0);
  });

  it("orders newest updated first with a stable tie-break", async () => {
    const a = await add("first");
    const b = await add("second");
    const c = await add("third");
    await t.run(async (ctx) => {
      await ctx.db.patch(a.id, { updatedAt: 1000 });
      await ctx.db.patch(b.id, { updatedAt: 1000 });
      await ctx.db.patch(c.id, { updatedAt: 500 });
    });
    const first = (await list()).notes.map((n) => n.body);
    expect(first).toEqual(["second", "first", "third"]);
    expect((await list()).notes.map((n) => n.body)).toEqual(first);
    await as("admin1").mutation(api.notes.update, {
      workspaceId: ws,
      noteId: c.id,
      body: "third, edited",
    });
    expect((await list()).notes[0]?.body).toBe("third, edited");
  });

  it("audit events record the note and organization ids but never the text", async () => {
    const { id } = await add("confidential partnership detail", "analyst1");
    await as("analyst1").mutation(api.notes.update, {
      workspaceId: ws,
      noteId: id,
      body: "changed secret text",
    });
    await as("analyst1").mutation(api.notes.remove, { workspaceId: ws, noteId: id });
    const events = (await t.run((ctx) => ctx.db.query("auditEvents").collect())).filter((e) =>
      e.action.startsWith("note."),
    );
    expect(events.map((e) => e.action)).toEqual(["note.added", "note.updated", "note.deleted"]);
    const dump = JSON.stringify(events);
    expect(dump).not.toMatch(/confidential|secret/);
    expect(events[0]?.details).toBe(`organization=${org}`);
  });

  it("changes nothing but the notes table and its audit rows", async () => {
    const tables = [
      "organizations",
      "accountReviews",
      "shortlist",
      "outreachDrafts",
      "approvals",
      "researchRuns",
    ] as const;
    const snap = () =>
      t.run(async (ctx) =>
        JSON.stringify(await Promise.all(tables.map((n) => ctx.db.query(n).collect()))),
      );
    const before = await snap();
    const { id } = await add("context");
    await as("admin1").mutation(api.notes.update, {
      workspaceId: ws,
      noteId: id,
      body: "more context",
    });
    await as("admin1").mutation(api.notes.remove, { workspaceId: ws, noteId: id });
    expect(await snap()).toBe(before);
  });

  it("no scoring, research, outreach or ranking module reads notes", () => {
    const files = import.meta.glob(["./*.ts", "./lib/*.ts", "../domain/**/*.ts"], {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    const readers = Object.entries(files)
      .filter(
        ([path]) =>
          !path.includes(".test.") &&
          !path.endsWith("/notes.ts") &&
          !path.endsWith("/schema.ts") &&
          !path.includes("_generated"),
      )
      .filter(([, src]) => /accountNotes|api\.notes|from "\.\/notes"/.test(src))
      .map(([path]) => path);
    expect(readers).toEqual([]);
  });
});
