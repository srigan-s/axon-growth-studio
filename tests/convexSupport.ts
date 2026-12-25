/// <reference types="vite/client" />
import workflowTest from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { parse } from "csv-parse/browser/esm/sync";
import { vi } from "vitest";
import type { Id } from "../convex/_generated/dataModel";
import { createAndStart } from "../convex/ingestion";
import schema from "../convex/schema";
import { sha256Hex } from "../domain/hash";
import { ROSTER_RETAINED_COLUMNS } from "../domain/roster/columns";
import { fixtureBytes, manifest } from "./helpers";

const modules = import.meta.glob("../convex/**/*.ts");

export const ISSUER = "https://issuer.test";
export const tokenOf = (subject: string): string => `${ISSUER}|${subject}`;

/** Fresh in-memory Convex with the real schema, real functions, the Workflow component, and the
 * documented Convex transaction limits ENFORCED (16 MiB, 32,000 docs read, 16,000 written, 4,096 queries). */
export function newTest() {
  const t = convexTest({ schema, modules, transactionLimits: true });
  workflowTest.register(t, "workflow");
  workflowTest.register(t, "leadershipWorkflow");
  return t;
}
export type T = ReturnType<typeof newTest>;

export const asUser = (t: T, subject: string) => t.withIdentity({ subject, issuer: ISSUER });

export async function seedWorkspace(t: T, name = "Test workspace"): Promise<Id<"workspaces">> {
  return t.run((ctx) => ctx.db.insert("workspaces", { name, createdAt: 0 }));
}

export async function seedMember(
  t: T,
  workspaceId: Id<"workspaces">,
  subject: string,
  roles: ("admin" | "analyst" | "reviewer")[],
  active = true,
): Promise<void> {
  await t.run(async (ctx) => {
    await ctx.db.insert("memberships", {
      workspaceId,
      subject: tokenOf(subject),
      roles,
      active,
      createdAt: 0,
    });
  });
}

/** Rows of the sanitized fixture, header first. */
export function fixtureRows(): string[][] {
  return parse(new TextDecoder().decode(fixtureBytes()), {
    relax_column_count: true,
  }) as string[][];
}

const quote = (cell: string) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

export function rowsToBytes(rows: string[][]): Uint8Array {
  return new TextEncoder().encode(`${rows.map((row) => row.map(quote).join(",")).join("\n")}\n`);
}

/** Applies an edit to the fixture rows (data rows only) and returns the resulting CSV bytes. */
export function mutateFixture(
  edit: (header: string[], rows: string[][]) => string[][] | undefined,
): Uint8Array {
  const all = fixtureRows();
  const header = all[0] as string[];
  const data = all.slice(1).map((row) => [...row]);
  const result = edit(header, data) ?? data;
  return rowsToBytes([header, ...result]);
}

export const colIndex = (header: string[], column: string): number => {
  const i = header.indexOf(column);
  if (i < 0) throw new Error(`no column ${column}`);
  return i;
};

export function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  const mock = vi.fn(async (input: unknown) => handler(String(input)));
  vi.stubGlobal("fetch", mock);
  return mock;
}
export const okBytes = (bytes: Uint8Array): Response =>
  new Response(bytes as BodyInit, { status: 200 });

let counter = 0;
export const nextOperationKey = (): string => `op-${Date.now()}-${++counter}-padding`;

export const FIXTURE_PROVENANCE = () =>
  ({
    kind: "sanitized_fixture",
    originalSha256: manifest().original.sha256 as string,
    derivation: manifest().derivation as string,
  }) as const;

/** Starts a durable import of the given bytes (fixture provenance) and runs the workflow to the end. */
export async function runImport(
  t: T,
  workspaceId: Id<"workspaces">,
  bytes: Uint8Array,
  options: {
    provenance?: Parameters<typeof createAndStart>[1]["provenance"];
    operationKey?: string;
    datasetKey?: string;
  } = {},
): Promise<{ snapshotId: Id<"sourceSnapshots">; deduped: boolean; sha: string }> {
  const sha = await sha256Hex(bytes);
  const started = await t.run((ctx) =>
    createAndStart(ctx, {
      workspaceId,
      expectedSha256: sha,
      operationKey: options.operationKey ?? nextOperationKey(),
      ...(options.datasetKey ? { datasetKey: options.datasetKey } : {}),
      actor: tokenOf("system-test"),
      provenance: options.provenance ?? FIXTURE_PROVENANCE(),
    }),
  );
  await settle(t, [started.snapshotId]);
  return { ...started, sha };
}

/** Every document in every table, serialized: used to prove excluded values are never persisted. */
export async function dumpDatabase(t: T): Promise<string> {
  return t.run(async (ctx) => {
    const tables = [
      "workspaces",
      "memberships",
      "datasetState",
      "sourceSnapshots",
      "sourceRecords",
      "importRejections",
      "organizations",
      "auditEvents",
    ] as const;
    const out: Record<string, unknown[]> = {};
    for (const table of tables) out[table] = await ctx.db.query(table).collect();
    return JSON.stringify(out);
  });
}

export const RETAINED = ROSTER_RETAINED_COLUMNS;

const TERMINAL = new Set(["active", "failed", "superseded"]);

/** Drives scheduled functions until every given snapshot is terminal. Bounded: the workpool keeps a
 * recurring report timer, so "run until nothing is scheduled" never terminates. */
export async function settle(
  t: T,
  snapshotIds: Id<"sourceSnapshots">[],
  maxRounds = 400,
): Promise<void> {
  for (let round = 0; round < maxRounds; round++) {
    await t.finishInProgressScheduledFunctions();
    const rows = await t.run((ctx) => Promise.all(snapshotIds.map((id) => ctx.db.get(id))));
    if (rows.every((r) => r && TERMINAL.has(r.status))) return;
    await vi.advanceTimersByTimeAsync(5_000);
  }
  throw new Error("settle: snapshots did not reach a terminal state");
}
