/// <reference types="vite/client" />
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_POLICY_KEY } from "../domain/qualification/config";
import {
  asUser,
  dumpDatabase,
  newTest,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  stubFetch,
  type T,
} from "../tests/convexSupport";
import { bytesOf, fixtureBytes } from "../tests/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const PY = "mssp_py2024_results";
const PARTS = "mssp_participants";
const py2024Bytes = () => new Uint8Array(readFileSync("fixtures/py2024/py2024.sanitized.csv"));
const partsBytes = () =>
  new Uint8Array(readFileSync("fixtures/participants/participants.sanitized.csv"));
const provenance = (path: string) => {
  const m = JSON.parse(readFileSync(path, "utf8"));
  return {
    kind: "sanitized_fixture",
    originalSha256: m.original.sha256,
    derivation: m.derivation,
  } as const;
};
const PY_PROV = () => provenance("fixtures/py2024/manifest.json");
const PARTS_PROV = () => provenance("fixtures/participants/manifest.json");

let served: Uint8Array = new Uint8Array();
const serve = async (bytes: Uint8Array, opts?: Parameters<typeof runImport>[3]) => {
  served = bytes;
  return runImport(t, workspaceId, bytes, opts);
};

let t: T;
let workspaceId: Id<"workspaces">;
const admin = () => asUser(t, "admin1");

beforeEach(async () => {
  vi.useFakeTimers();
  stubFetch(async () => okBytes(served));
  t = newTest();
  workspaceId = await seedWorkspace(t);
  await seedMember(t, workspaceId, "admin1", ["admin"]);
  await seedMember(t, workspaceId, "analyst1", ["analyst"]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const states = () => t.run((ctx) => ctx.db.query("datasetState").collect());
const snap = (id: Id<"sourceSnapshots">) => t.run((ctx) => ctx.db.get(id));
const listAll = (extra: Record<string, unknown> = {}) =>
  admin().query(api.organizations.list, { workspaceId, status: "active", limit: 50, ...extra });

async function importAll() {
  const roster = await serve(fixtureBytes());
  const py = await serve(py2024Bytes(), {
    datasetKey: PY,
    provenance: PY_PROV(),
  });
  const parts = await serve(partsBytes(), {
    datasetKey: PARTS,
    provenance: PARTS_PROV(),
  });
  return { roster, py, parts };
}

describe("enrichment imports reuse the ingestion pipeline", () => {
  it("activates three independent datasets; participants stage one record per ACO with reconciled counts", async () => {
    const { roster, py, parts } = await importAll();
    expect((await snap(roster.snapshotId))?.status).toBe("active");
    expect(await snap(py.snapshotId)).toMatchObject({
      status: "active",
      accepted: 476,
      records: 476,
      rejected: 0,
    });
    expect(await snap(parts.snapshotId)).toMatchObject({
      status: "active",
      rowsRead: 15370,
      accepted: 15329,
      duplicate: 41,
      records: 511,
      provenance: { kind: "sanitized_fixture" },
    });
    expect((await states()).map((s) => s.datasetKey).sort()).toEqual([
      "mssp_participants",
      PY,
      "mssp_roster",
    ]);
    // PY2024/participants activation upserts no organizations.
    const orgs = await t.run((ctx) => ctx.db.query("organizations").collect());
    expect(orgs).toHaveLength(511);
  });

  it("is idempotent: re-requesting active bytes returns the same snapshot", async () => {
    await importAll();
    const again = await serve(py2024Bytes(), {
      datasetKey: PY,
      provenance: PY_PROV(),
    });
    expect(again.deduped).toBe(true);
  });

  it("fails closed: a record rejection keeps the previous PY2024 snapshot active", async () => {
    const good = await serve(py2024Bytes(), {
      datasetKey: PY,
      provenance: PY_PROV(),
    });
    const lines = new TextDecoder().decode(py2024Bytes()).split("\n");
    const header = (lines[0] ?? "").split(",");
    const cols = (lines[1] ?? "").split(",");
    cols[header.indexOf("N_AB")] = "12k";
    lines[1] = cols.join(",");
    const bad = await serve(bytesOf(lines.join("\n")), {
      datasetKey: PY,
      provenance: PY_PROV(),
    });
    expect(await snap(bad.snapshotId)).toMatchObject({
      status: "failed",
      failureCode: "record_rejections",
    });
    const st = (await states()).find((s) => s.datasetKey === PY);
    expect(st?.activeSnapshotId).toBe(good.snapshotId);
    expect((await snap(good.snapshotId))?.status).toBe("active");
  });

  it("a newer PY2024 snapshot supersedes the old one atomically", async () => {
    const first = await serve(py2024Bytes(), {
      datasetKey: PY,
      provenance: PY_PROV(),
    });
    const text = new TextDecoder()
      .decode(py2024Bytes())
      .trimEnd()
      .split("\n")
      .slice(0, -1)
      .join("\n");
    const second = await serve(bytesOf(`${text}\n`), {
      datasetKey: PY,
      provenance: PY_PROV(),
    });
    expect((await snap(first.snapshotId))?.status).toBe("superseded");
    expect((await snap(second.snapshotId))?.status).toBe("active");
  });

  it("never persists contact-like content from a participants file that still carries contact columns", async () => {
    const synth = ["leak", "example.test"].join("@");
    const phone = ["555", "010", "0199"].join("-");
    const text = `ACO_ID ,Par_LBN,ACO_Exec_Email,ACO_Exec_Phone\nA1001,Alpha Clinic,${synth},${phone}\n`;
    const { snapshotId } = await serve(bytesOf(text), {
      datasetKey: PARTS,
      provenance: PARTS_PROV(),
    });
    expect((await snap(snapshotId))?.status).toBe("active");
    const dump = await dumpDatabase(t);
    expect(dump).not.toContain(synth);
    expect(dump).not.toContain(phone);
    expect(dump).toContain("Alpha Clinic");
  });

  it("uses bounded activation: far below transaction limits", async () => {
    const parts = await serve(partsBytes(), {
      datasetKey: PARTS,
      provenance: PARTS_PROV(),
    });
    const usage = (await snap(parts.snapshotId))?.activationUsage;
    expect(usage?.documentsRead).toBeLessThan(2_000);
    expect(usage?.documentsWritten).toBeLessThan(10);
  });

  it("rejects an unknown dataset key from the admin API", async () => {
    await expect(
      admin().mutation(api.ingestion.startPinnedImport, {
        workspaceId,
        datasetKey: ["mssp", "py2025", "results"].join("_") as never,
      }),
    ).rejects.toThrow();
  });
});

describe("qualification served by Convex queries", () => {
  it("directory rows carry scores; research-required accounts rank by coverage then ACO ID (D48)", async () => {
    await importAll();
    const page = await listAll();
    const first = page.items[0];
    expect(first?.q.coverage).toBeGreaterThan(0);
    // CMS-only evidence never reaches coverage 70, so every row is Research required and the order is
    // coverage descending, then ACO ID: an incomplete high fit cannot outrank better-covered accounts.
    expect(page.items.every((i) => i.q.disposition.key === "research_required")).toBe(true);
    const keys = page.items.map((i) => [i.q.coverage, i.externalId] as const);
    const expected = [...keys].sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]));
    expect(keys).toEqual(expected);
    const all = (await listAll({ limit: 50, sort: "name" })).total;
    expect(all).toBe(511);
    const withEvidence = await listAll({ evidence: "py2024" });
    expect(withEvidence.total).toBeLessThan(511);
    expect(withEvidence.total).toBeGreaterThan(300);
    expect(withEvidence.items.every((i) => i.q.hasPy2024)).toBe(true);
  });

  it("works with the roster only: everything honest, nothing negative", async () => {
    await serve(fixtureBytes());
    const page = await listAll();
    expect(page.total).toBe(511);
    expect(
      page.items.every((i) => i.q.coverage === 20 && i.q.observedFit === null && !i.q.hasPy2024),
    ).toBe(true);
  });

  it("detail returns breakdown, citations with periods and hashes, and capped participants", async () => {
    await importAll();
    const page = await listAll({ limit: 50 });
    const target = (await listAll({ search: "A2811" })).items[0] ?? page.items[0];
    if (!target) throw new Error("no org");
    const detail = await admin().query(api.organizations.get, {
      workspaceId,
      organizationId: target._id,
    });
    expect(detail.qualification.dimensions).toHaveLength(6);
    expect(detail.qualification.policyVersion).toBe(DEFAULT_POLICY_KEY);
    expect(detail.qualification.strategyRevision).toBe(0);
    expect(detail.citations.map((c) => c.period)).toEqual(["2026", "PY2024", "2026"]);
    expect(detail.citations.every((c) => c.present === false || c.rowHash !== null)).toBe(true);
    expect(detail.participants.names.length).toBeLessThanOrEqual(25);
  });

  it("non-members cannot read scores (existence hidden)", async () => {
    await importAll();
    await expect(
      asUser(t, "stranger").query(api.organizations.list, { workspaceId, status: "active" }),
    ).rejects.toThrow();
  });
});
