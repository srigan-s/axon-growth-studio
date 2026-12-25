/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "../domain/hash";
import { parseRosterCsv } from "../domain/roster/parse";
import {
  asUser,
  colIndex,
  dumpDatabase,
  FIXTURE_PROVENANCE,
  fixtureRows,
  mutateFixture,
  newTest,
  nextOperationKey,
  okBytes,
  rowsToBytes,
  runImport,
  seedMember,
  seedWorkspace,
  settle,
  stubFetch,
  type T,
  tokenOf,
} from "../tests/convexSupport";
import { fixtureBytes, manifest } from "../tests/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ROSTER_SOURCE } from "./sources";

let t: T;
let workspaceId: Id<"workspaces">;
const admin = () => asUser(t, "admin1");

beforeEach(async () => {
  vi.useFakeTimers();
  t = newTest();
  workspaceId = await seedWorkspace(t);
  await seedMember(t, workspaceId, "admin1", ["admin"]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function orgs(status: "active" | "historical_only") {
  const all: Awaited<ReturnType<typeof listPage>>["items"] = [];
  let cursor: string | undefined;
  do {
    const page = await listPage(status, cursor);
    all.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return all;
}
const listPage = (status: "active" | "historical_only", cursor?: string) =>
  admin().query(api.organizations.list, {
    workspaceId,
    status,
    limit: 50,
    ...(cursor ? { cursor } : {}),
  });

const snapshot = (id: Id<"sourceSnapshots">) => t.run((ctx) => ctx.db.get(id));
const state = () =>
  t.run((ctx) =>
    ctx.db
      .query("datasetState")
      .collect()
      .then((rows) => rows[0] ?? null),
  );
const countTable = (table: "sourceRecords" | "organizations" | "importRejections") =>
  t.run(async (ctx) => (await ctx.db.query(table).collect()).length);

async function importFixture() {
  stubFetch(async () => okBytes(fixtureBytes()));
  return runImport(t, workspaceId, fixtureBytes());
}

describe("full 511-record activation, provenance and transaction limits", () => {
  it("stages and atomically activates all 511 verified records through the durable workflow", async () => {
    const { snapshotId } = await importFixture();
    const snap = await snapshot(snapshotId);
    expect(snap).toMatchObject({
      status: "active",
      rowsRead: 511,
      accepted: 511,
      rejected: 0,
      duplicate: 0,
      nonRecord: 0,
    });
    expect((await state())?.activeSnapshotId).toBe(snapshotId);
    expect(await countTable("sourceRecords")).toBe(511);
    expect(await countTable("organizations")).toBe(511);
    const active = await orgs("active");
    expect(active).toHaveLength(511);
    expect(new Set(active.map((o) => o.externalId)).size).toBe(511);
    expect(await orgs("historical_only")).toHaveLength(0);
  });

  it("records both hashes and marks fixture provenance distinct from original source", async () => {
    const { snapshotId } = await importFixture();
    const snap = await snapshot(snapshotId);
    const m = manifest();
    expect(snap?.inputSha256).toBe(m.fixture.sha256);
    expect(snap?.provenance).toEqual({
      kind: "sanitized_fixture",
      originalSha256: m.original.sha256,
      derivation: m.derivation,
    });
    expect(snap?.inputSha256).not.toBe(m.original.sha256);
    expect(snap).toMatchObject({
      sourceUrl: ROSTER_SOURCE.url,
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      parserVersion: ROSTER_SOURCE.parserVersion,
    });
    expect(snap?.schemaHash).toMatch(/^[0-9a-f]{64}$/);
    expect(snap?.bytes).toBe(m.fixture.bytes);
  });

  it("the public start path always records original provenance and admits no client-supplied provenance", async () => {
    stubFetch(async () => okBytes(fixtureBytes()));
    const sha = await sha256Hex(fixtureBytes());
    const started = await admin().mutation(api.ingestion.startRosterImport, {
      workspaceId,
      expectedSha256: sha,
      operationKey: nextOperationKey(),
    });
    await settle(t, [started.snapshotId]);
    expect((await snapshot(started.snapshotId))?.provenance).toEqual({ kind: "original" });
  });

  it("measures activation usage and stays far inside the documented Convex transaction limits", async () => {
    const { snapshotId } = await importFixture();
    const usage = (await snapshot(snapshotId))?.activationUsage;
    expect(usage).toBeDefined();
    if (!usage) return;
    // Convex limits: 32,000 docs read, 16,000 docs written, 4,096 index ranges, 16 MiB read/written.
    expect(usage.documentsRead).toBeLessThan(2_000);
    expect(usage.documentsWritten).toBeLessThan(1_500);
    expect(usage.databaseQueries).toBeLessThan(100);
    expect(usage.bytesRead).toBeLessThan(4 * 1024 * 1024);
    expect(usage.bytesWritten).toBeLessThan(4 * 1024 * 1024);
    // Reported for the record (visible in test output).
    process.stdout.write(`activation usage (511 records): ${JSON.stringify(usage)}\n`);
  });

  it("handles a roster at the supported maximum within enforced limits", async () => {
    const rows = fixtureRows();
    const header = rows[0] as string[];
    const template = rows[1] as string[];
    const idCol = colIndex(header, "aco_id");
    const nameCol = colIndex(header, "aco_name");
    const count = 2_500;
    const data: string[][] = [];
    for (let i = 1; i <= count; i++) {
      const row = [...template];
      row[idCol] = `A${String(i).padStart(4, "0")}`;
      row[nameCol] = `Synthetic Organization ${i}`;
      data.push(row);
    }
    const bytes = rowsToBytes([header, ...data]);
    stubFetch(async () => okBytes(bytes));
    const { snapshotId } = await runImport(t, workspaceId, bytes);
    const snap = await snapshot(snapshotId);
    expect(snap?.status).toBe("active");
    expect(snap?.accepted).toBe(count);
    process.stdout.write(
      `activation usage (${count} records): ${JSON.stringify(snap?.activationUsage)}\n`,
    );
    expect(snap?.activationUsage?.bytesRead ?? 0).toBeLessThan(8 * 1024 * 1024);
  }, 180_000);
});

describe("idempotency and retried steps", () => {
  it("re-requesting an import of the same bytes or operation key returns the existing snapshot", async () => {
    const first = await importFixture();
    const sha = first.sha;
    const again = await admin().mutation(api.ingestion.startRosterImport, {
      workspaceId,
      expectedSha256: sha,
      operationKey: nextOperationKey(),
    });
    expect(again).toEqual({ snapshotId: first.snapshotId, deduped: true });
    const sameKey = await t.run(async (ctx) => {
      const snap = await ctx.db.get(first.snapshotId);
      return snap?.operationKey ?? "";
    });
    const byKey = await admin().mutation(api.ingestion.startRosterImport, {
      workspaceId,
      expectedSha256: await sha256Hex(new Uint8Array([1, 2, 3])),
      operationKey: sameKey,
    });
    expect(byKey.snapshotId).toBe(first.snapshotId);
    await settle(t, [first.snapshotId]);
    expect(await countTable("organizations")).toBe(511);
    expect(await countTable("sourceRecords")).toBe(511);
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("sourceSnapshots")
          .collect()
          .then((r) => r.length),
      ),
    ).toBe(1);
  });

  it("re-running activation is a no-op that creates no duplicate organizations", async () => {
    const { snapshotId } = await importFixture();
    const before = (await state())?.version;
    const result = await t.mutation(internal.ingestionStore.activateSnapshot, { snapshotId });
    expect(result.outcome).toBe("already_active");
    expect((await state())?.version).toBe(before);
    expect(await countTable("organizations")).toBe(511);
  });

  it("a repeated staging chunk and a restarted staging step never duplicate records", async () => {
    stubFetch(async () => okBytes(fixtureBytes()));
    const sha = await sha256Hex(fixtureBytes());
    const snapshotId = await insertSnapshot(sha);
    const parsed = await parseRosterCsv(fixtureBytes());
    if (!parsed.ok) throw new Error("fixture must parse");
    const chunk = parsed.accepted.slice(0, 100).map((r) => ({
      rowKey: r.acoId,
      rowNumber: r.rowNumber,
      rowHash: r.rowHash,
      cells: r.cells,
    }));
    await t.mutation(internal.ingestionStore.stageChunk, { snapshotId, records: chunk });
    await t.mutation(internal.ingestionStore.stageChunk, { snapshotId, records: chunk }); // retried chunk
    expect(await countTable("sourceRecords")).toBe(100);
    // The step restarts after a crash: it must clear and re-stage, ending with exactly 511.
    const outcome = await t.action(internal.ingestionActions.fetchAndStage, { snapshotId });
    expect(outcome.outcome).toBe("staged");
    expect(await countTable("sourceRecords")).toBe(511);
  });

  it("a transient failure is retried by the workflow and ends with exactly one set of records", async () => {
    let calls = 0;
    const mock = stubFetch(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("network down");
      return okBytes(fixtureBytes());
    });
    const { snapshotId } = await runImport(t, workspaceId, fixtureBytes());
    expect(mock.mock.calls.length).toBe(2);
    expect((await snapshot(snapshotId))?.status).toBe("active");
    expect(await countTable("sourceRecords")).toBe(511);
    expect(await countTable("organizations")).toBe(511);
  });
});

async function insertSnapshot(sha: string, base: Id<"sourceSnapshots"> | null = null) {
  return t.run((ctx) =>
    ctx.db.insert("sourceSnapshots", {
      workspaceId,
      datasetKey: ROSTER_SOURCE.datasetKey,
      status: "staging",
      expectedSha256: sha,
      provenance: FIXTURE_PROVENANCE(),
      sourceUrl: ROSTER_SOURCE.url,
      periodStart: ROSTER_SOURCE.periodStart,
      periodEnd: ROSTER_SOURCE.periodEnd,
      parserVersion: ROSTER_SOURCE.parserVersion,
      baseSnapshotId: base,
      operationKey: nextOperationKey(),
      createdBy: tokenOf("test"),
      createdAt: 0,
    }),
  );
}

describe("successive snapshots, identity and roster membership", () => {
  it("keeps one organization per ID and records name changes in history under the stable ID", async () => {
    await importFixture();
    const before = (await orgs("active")).find((o) => o.externalId === "A2811");
    const renamed = mutateFixture((header, rows) => {
      const row = rows.find((r) => r[colIndex(header, "aco_id")] === "A2811");
      if (row) row[colIndex(header, "aco_name")] = "Renamed Test ACO";
    });
    stubFetch(async () => okBytes(renamed));
    await runImport(t, workspaceId, renamed);
    const after = (await orgs("active")).find((o) => o.externalId === "A2811");
    expect(after?._id).toBe(before?._id);
    expect(after?.name).toBe("Renamed Test ACO");
    expect(await countTable("organizations")).toBe(511);
    const detail = await admin().query(api.organizations.get, {
      workspaceId,
      organizationId: after?._id as Id<"organizations">,
    });
    expect(detail.organization.nameHistory.map((h) => h.name)).toEqual([
      before?.name,
      "Renamed Test ACO",
    ]);
    // Supersession: the first snapshot is superseded, the second is active.
    const statuses = await t.run((ctx) =>
      ctx.db
        .query("sourceSnapshots")
        .collect()
        .then((rows) => rows.map((r) => r.status).sort()),
    );
    expect(statuses).toEqual(["active", "superseded"]);
  });

  it("keeps duplicate names under different IDs as separate organizations", async () => {
    await importFixture();
    const active = await orgs("active");
    const byName = (id: string) => active.find((o) => o.externalId === id)?.name;
    expect(byName("A2599")).toBe(byName("A2600"));
    expect(byName("A5260")).toBe(byName("A5702"));
    expect(active.find((o) => o.externalId === "A2599")?._id).not.toBe(
      active.find((o) => o.externalId === "A2600")?._id,
    );
  });

  it("marks an organization absent from a fully valid new roster historical_only, then reactivates the same record", async () => {
    await importFixture();
    const original = (await orgs("active")).find((o) => o.externalId === "A5554");
    const without = mutateFixture((header, rows) =>
      rows.filter((r) => r[colIndex(header, "aco_id")] !== "A5554"),
    );
    stubFetch(async () => okBytes(without));
    await runImport(t, workspaceId, without);
    expect((await orgs("active")).some((o) => o.externalId === "A5554")).toBe(false);
    const historical = await orgs("historical_only");
    expect(historical.map((o) => o.externalId)).toEqual(["A5554"]);
    expect(historical[0]?._id).toBe(original?._id);
    expect(await countTable("organizations")).toBe(511); // never deleted

    stubFetch(async () => okBytes(fixtureBytes()));
    await runImport(t, workspaceId, fixtureBytes());
    const back = (await orgs("active")).find((o) => o.externalId === "A5554");
    expect(back?._id).toBe(original?._id);
    expect(await orgs("historical_only")).toHaveLength(0);
  });
});

describe("fail-closed handling and previous-snapshot preservation", () => {
  async function expectPreserved(
    previous: Id<"sourceSnapshots">,
    versionBefore: number | undefined,
  ) {
    expect((await state())?.activeSnapshotId).toBe(previous);
    expect((await state())?.version).toBe(versionBefore);
    expect((await snapshot(previous))?.status).toBe("active");
    expect(await orgs("active")).toHaveLength(511);
    expect(await orgs("historical_only")).toHaveLength(0);
  }

  it("a rejected record for an organization present in the previous snapshot blocks activation and causes no false historical_only", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const broken = mutateFixture((header, rows) => {
      const row = rows.find((r) => r[colIndex(header, "aco_id")] === "A2811");
      if (row) row[colIndex(header, "current_start_date")] = "13/45/2026";
    });
    stubFetch(async () => okBytes(broken));
    const { snapshotId } = await runImport(t, workspaceId, broken);
    const snap = await snapshot(snapshotId);
    expect(snap).toMatchObject({
      status: "failed",
      failureKind: "validation",
      failureCode: "record_rejections",
      rejected: 1,
      accepted: 510,
    });
    await expectPreserved(first.snapshotId, version);
    const report = await admin().query(api.snapshots.get, { workspaceId, snapshotId });
    expect(report.rejections).toEqual([
      {
        rowNumber: expect.any(Number),
        acoId: "A2811",
        issues: [{ column: "current_start_date", reason: "date_unparseable" }],
      },
    ]);
    expect((await orgs("active")).find((o) => o.externalId === "A2811")?.rosterStatus).toBe(
      "active",
    );
  });

  it("conflicting duplicate ACO IDs block activation and reject both rows", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const conflicting = mutateFixture((header, rows) => {
      const source = rows.find((r) => r[colIndex(header, "aco_id")] === "A2811") as string[];
      const copy = [...source];
      copy[colIndex(header, "aco_name")] = "A Different Name";
      rows.push(copy);
    });
    stubFetch(async () => okBytes(conflicting));
    const { snapshotId } = await runImport(t, workspaceId, conflicting);
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "failed",
      failureCode: "record_rejections",
      rejected: 2,
    });
    const report = await admin().query(api.snapshots.get, { workspaceId, snapshotId });
    expect(report.rejections.every((r) => r.issues[0]?.reason === "conflicting_duplicate_id")).toBe(
      true,
    );
    await expectPreserved(first.snapshotId, version);
  });

  it("collapses exact duplicate rows with accounting retained, and activates", async () => {
    const withDuplicate = mutateFixture((_header, rows) => {
      rows.push([...(rows[0] as string[])]);
    });
    stubFetch(async () => okBytes(withDuplicate));
    const { snapshotId } = await runImport(t, workspaceId, withDuplicate);
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "active",
      rowsRead: 512,
      accepted: 511,
      duplicate: 1,
      rejected: 0,
    });
  });

  it("separates verified non-record artifacts (blank rows) from invalid organization records", async () => {
    const blank = mutateFixture((header, rows) => {
      rows.push(header.map(() => ""));
    });
    stubFetch(async () => okBytes(blank));
    const { snapshotId } = await runImport(t, workspaceId, blank);
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "active",
      rowsRead: 512,
      accepted: 511,
      nonRecord: 1,
      rejected: 0,
    });
  });

  it("malformed CSV quoting fails the import safely without retrying and keeps the previous snapshot", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const bad = new TextEncoder().encode(
      `${new TextDecoder().decode(fixtureBytes())}A9999,"never closed,1\n`,
    );
    const mock = stubFetch(async () => okBytes(bad));
    const { snapshotId } = await runImport(t, workspaceId, bad);
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "failed",
      failureKind: "validation",
      failureCode: "malformed_csv",
    });
    expect(mock.mock.calls.length).toBe(1); // validation failures are never retried
    await expectPreserved(first.snapshotId, version);
  });

  it("a hash mismatch is a validation failure and is not retried", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const other = mutateFixture((_h, rows) => rows.slice(1)); // genuinely different bytes
    const served = new Uint8Array([...other, 10]); // differs from the expected hash
    const mock = stubFetch(async () => okBytes(served));
    const { snapshotId } = await runImport(t, workspaceId, other); // expects other's hash
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "failed",
      failureKind: "validation",
      failureCode: "hash_mismatch",
    });
    expect(mock.mock.calls.length).toBe(1);
    await expectPreserved(first.snapshotId, version);
  });

  it("a permanent HTTP error is an operational failure that is not retried", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const mock = stubFetch(async () => new Response("", { status: 404 }));
    const changed = mutateFixture((_h, rows) => rows.slice(1));
    const { snapshotId } = await runImport(t, workspaceId, changed);
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "failed",
      failureKind: "operational",
      failureCode: "http_404",
    });
    expect(mock.mock.calls.length).toBe(1);
    await expectPreserved(first.snapshotId, version);
  });

  it("a persistent transient failure exhausts the configured retries, fails operationally, and preserves the previous snapshot", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const mock = stubFetch(async () => new Response("", { status: 503 }));
    const changed = mutateFixture((_h, rows) => rows.slice(1));
    const { snapshotId } = await runImport(t, workspaceId, changed);
    expect(await snapshot(snapshotId)).toMatchObject({
      status: "failed",
      failureKind: "operational",
      failureCode: "workflow_failed",
    });
    expect(mock.mock.calls.length).toBe(4); // maxAttempts configured on the WorkflowManager
    await expectPreserved(first.snapshotId, version);
  });

  it("an interrupted import (crash mid-staging) leaves the previous snapshot active and the partial one inert", async () => {
    const first = await importFixture();
    const version = (await state())?.version;
    const changed = mutateFixture((_h, rows) => rows.slice(1));
    const sha = await sha256Hex(changed);
    const partial = await insertSnapshot(sha, first.snapshotId);
    const parsed = await parseRosterCsv(changed);
    if (!parsed.ok) throw new Error("must parse");
    await t.mutation(internal.ingestionStore.beginStaging, { snapshotId: partial });
    await t.mutation(internal.ingestionStore.stageChunk, {
      snapshotId: partial,
      records: parsed.accepted.slice(0, 100).map((r) => ({
        rowKey: r.acoId,
        rowNumber: r.rowNumber,
        rowHash: r.rowHash,
        cells: r.cells,
      })),
    });
    // ...process dies here. Nothing was finalized or activated.
    expect(
      (await t.mutation(internal.ingestionStore.activateSnapshot, { snapshotId: partial })).outcome,
    ).toBe("not_validated");
    await expectPreserved(first.snapshotId, version);
    expect((await snapshot(partial))?.status).toBe("staging");
    // Readers still see the previous snapshot's data.
    expect(await countTable("organizations")).toBe(511);
  });
});

describe("concurrent activation", () => {
  it("of two validated snapshots: exactly one wins, the other fails with CONFLICT, no corruption", async () => {
    const bytesA = fixtureBytes();
    const bytesB = mutateFixture((header, rows) => {
      const row = rows.find((r) => r[colIndex(header, "aco_id")] === "A2811");
      if (row) row[colIndex(header, "aco_name")] = "Competing Name";
    });
    const stage = async (bytes: Uint8Array) => {
      stubFetch(async () => okBytes(bytes));
      const id = await insertSnapshot(await sha256Hex(bytes));
      expect(
        (await t.action(internal.ingestionActions.fetchAndStage, { snapshotId: id })).outcome,
      ).toBe("staged");
      return id;
    };
    const a = await stage(bytesA);
    const b = await stage(bytesB);
    const results = await Promise.all([
      t.mutation(internal.ingestionStore.activateSnapshot, { snapshotId: a }),
      t.mutation(internal.ingestionStore.activateSnapshot, { snapshotId: b }),
    ]);
    expect(results.map((r) => r.outcome).sort()).toEqual(["activated", "conflict"]);
    const [sa, sb] = [await snapshot(a), await snapshot(b)];
    const winner = sa?.status === "active" ? sa : sb;
    const loser = sa?.status === "active" ? sb : sa;
    expect(winner?.status).toBe("active");
    expect(loser).toMatchObject({
      status: "failed",
      failureKind: "conflict",
      failureCode: "CONFLICT",
    });
    expect((await state())?.activeSnapshotId).toBe(winner?._id);
    expect(await countTable("organizations")).toBe(511);
    const a2811 = (await orgs("active")).find((o) => o.externalId === "A2811");
    expect(a2811?.name).toBe(winner?._id === b ? "Competing Name" : (a2811?.name as string));
    expect(a2811?.name === "Competing Name").toBe(winner?._id === b);
  });

  it("of two workflow-driven imports started together: one becomes active, the other conflicts", async () => {
    const bytesB = mutateFixture((header, rows) => {
      const row = rows.find((r) => r[colIndex(header, "aco_id")] === "A2811");
      if (row) row[colIndex(header, "aco_name")] = "Competing Name";
    });
    const bodies = new Map<string, Uint8Array>();
    stubFetch(async () => okBytes(bodies.get("current") ?? fixtureBytes()));
    const shaA = await sha256Hex(fixtureBytes());
    const shaB = await sha256Hex(bytesB);
    // Serve whichever bytes match the snapshot being fetched: both imports use the same URL, so
    // alternate responses in request order.
    const queue = [fixtureBytes(), bytesB];
    stubFetch(async () => okBytes(queue.shift() ?? fixtureBytes()));
    const { createAndStart } = await import("./ingestion");
    const ids = await Promise.all(
      [shaA, shaB].map((sha) =>
        t.run((ctx) =>
          createAndStart(ctx, {
            workspaceId,
            expectedSha256: sha,
            operationKey: nextOperationKey(),
            actor: tokenOf("system-test"),
            provenance: FIXTURE_PROVENANCE(),
          }),
        ),
      ),
    );
    await settle(
      t,
      ids.map((i) => i.snapshotId),
    );
    const statuses = await Promise.all(ids.map((i) => snapshot(i.snapshotId)));
    const active = statuses.filter((s) => s?.status === "active");
    expect(active).toHaveLength(1);
    expect((await state())?.activeSnapshotId).toBe(active[0]?._id);
    expect(await countTable("organizations")).toBe(511);
  });
});

describe("excluded contact fields never enter persisted records, logs or errors", () => {
  const MARKER = "SYNTHETIC-EXCLUDED";
  const EXCLUDED = [
    "aco_address",
    "aco_exec_name",
    "aco_exec_email",
    "aco_exec_phone",
    "aco_public_name",
    "aco_public_email",
    "aco_public_phone",
    "aco_compliance_contact_name",
    "aco_medical_director_name",
    "lat",
    "long",
  ];

  function withExcluded(breakRow = false): Uint8Array {
    const all = fixtureRows();
    const header = [...(all[0] as string[]), ...EXCLUDED];
    const idCol = colIndex(header, "aco_id");
    const data = all.slice(1).map((row) => {
      const id = row[idCol] ?? "";
      const extra = EXCLUDED.map((c) => `${MARKER}-${c}-${id}`);
      const merged = [...row, ...extra];
      if (breakRow && id === "A2811") merged[colIndex(header, "current_start_date")] = "not-a-date";
      return merged;
    });
    return rowsToBytes([header, ...data]);
  }

  it("drops all 11 excluded columns on a successful import of a 32-column file", async () => {
    const logs: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      });
    }
    const bytes = withExcluded();
    stubFetch(async () => okBytes(bytes));
    const { snapshotId } = await runImport(t, workspaceId, bytes);
    const snap = await snapshot(snapshotId);
    expect(snap).toMatchObject({ status: "active", accepted: 511 });
    expect(await dumpDatabase(t)).not.toContain(MARKER);
    expect(logs.join("\n")).not.toContain(MARKER);
    // The raw bytes (which do contain the marker) are not what is stored: only the hash is.
    expect(snap?.inputSha256).toBe(await sha256Hex(bytes));
  });

  it("does not leak excluded values through rejection reports, failure messages or logs", async () => {
    const logs: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      });
    }
    const bytes = withExcluded(true);
    stubFetch(async () => okBytes(bytes));
    const { snapshotId } = await runImport(t, workspaceId, bytes);
    expect((await snapshot(snapshotId))?.status).toBe("failed");
    const report = await admin().query(api.snapshots.get, { workspaceId, snapshotId });
    expect(JSON.stringify(report)).not.toContain(MARKER);
    expect(await dumpDatabase(t)).not.toContain(MARKER);
    expect(logs.join("\n")).not.toContain(MARKER);
  });
});
