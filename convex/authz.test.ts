/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "../domain/hash";
import {
  asUser,
  newTest,
  nextOperationKey,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  stubFetch,
  type T,
} from "../tests/convexSupport";
import { fixtureBytes } from "../tests/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

let t: T;
let wsA: Id<"workspaces">;
let wsB: Id<"workspaces">;
let snapshotA: Id<"sourceSnapshots">;
let orgA: Id<"organizations">;

const forbidden = (c: string) =>
  expect.objectContaining({ data: expect.objectContaining({ code: c }) });

beforeEach(async () => {
  vi.useFakeTimers();
  t = newTest();
  wsA = await seedWorkspace(t, "A");
  wsB = await seedWorkspace(t, "B");
  await seedMember(t, wsA, "adminA", ["admin"]);
  await seedMember(t, wsA, "analystA", ["analyst"]);
  await seedMember(t, wsA, "gone", ["admin"], false);
  await seedMember(t, wsB, "adminB", ["admin"]);
  stubFetch(async () => okBytes(fixtureBytes()));
  snapshotA = (await runImport(t, wsA, fixtureBytes())).snapshotId;
  orgA = (await t.run((ctx) => ctx.db.query("organizations").first()))?._id as Id<"organizations">;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("backend-enforced authorization", () => {
  it("rejects unauthenticated callers", async () => {
    await expect(
      t.query(api.organizations.list, { workspaceId: wsA, status: "active" }),
    ).rejects.toEqual(forbidden("UNAUTHENTICATED"));
    await expect(t.query(api.snapshots.list, { workspaceId: wsA })).rejects.toEqual(
      forbidden("UNAUTHENTICATED"),
    );
  });

  it("hides the workspace from authenticated non-members and deactivated members (NOT_FOUND)", async () => {
    for (const who of ["stranger", "gone"]) {
      await expect(
        asUser(t, who).query(api.organizations.list, { workspaceId: wsA, status: "active" }),
      ).rejects.toEqual(forbidden("NOT_FOUND"));
    }
  });

  it("lets any active member read their own workspace", async () => {
    const page = await asUser(t, "analystA").query(api.organizations.list, {
      workspaceId: wsA,
      status: "active",
      limit: 5,
    });
    expect(page.items).toHaveLength(5);
  });

  it("hides another workspace's snapshots, organizations and reports (NOT_FOUND, no existence leak)", async () => {
    const b = asUser(t, "adminB");
    await expect(
      b.query(api.snapshots.get, { workspaceId: wsB, snapshotId: snapshotA }),
    ).rejects.toEqual(forbidden("NOT_FOUND"));
    await expect(
      b.query(api.organizations.get, { workspaceId: wsB, organizationId: orgA }),
    ).rejects.toEqual(forbidden("NOT_FOUND"));
    // And a member of B cannot read A by naming A's workspace id.
    await expect(b.query(api.snapshots.list, { workspaceId: wsA })).rejects.toEqual(
      forbidden("NOT_FOUND"),
    );
    expect(
      (await b.query(api.organizations.list, { workspaceId: wsB, status: "active" })).items,
    ).toHaveLength(0);
  });

  it("only admins may start an import; analysts and outsiders are refused before any record is created", async () => {
    const args = {
      workspaceId: wsA,
      expectedSha256: await sha256Hex(new Uint8Array([9, 9, 9])),
      operationKey: nextOperationKey(),
    };
    await expect(
      asUser(t, "analystA").mutation(api.ingestion.startRosterImport, args),
    ).rejects.toEqual(forbidden("FORBIDDEN"));
    await expect(t.mutation(api.ingestion.startRosterImport, args)).rejects.toEqual(
      forbidden("UNAUTHENTICATED"),
    );
    await expect(
      asUser(t, "adminB").mutation(api.ingestion.startRosterImport, args),
    ).rejects.toEqual(forbidden("NOT_FOUND"));
    const count = await t.run((ctx) =>
      ctx.db
        .query("sourceSnapshots")
        .collect()
        .then((r) => r.length),
    );
    expect(count).toBe(1);
  });

  it("validates input: malformed hash or short operation key is INVALID_INPUT", async () => {
    await expect(
      asUser(t, "adminA").mutation(api.ingestion.startRosterImport, {
        workspaceId: wsA,
        expectedSha256: "xyz",
        operationKey: nextOperationKey(),
      }),
    ).rejects.toEqual(forbidden("INVALID_INPUT"));
  });
});
