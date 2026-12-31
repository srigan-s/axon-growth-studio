/// <reference types="vite/client" />
import workflowTest from "@convex-dev/workflow/test";
import workpoolTest from "@convex-dev/workpool/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { emptyRun } from "../convex/ingest";
import schema from "../convex/schema";
import type { RawSource } from "../domain/sources/types";

const modules = import.meta.glob("../convex/**/*.ts");
export const ISSUER = "https://issuer.test";
export const tokenOf = (subject: string) => `${ISSUER}|${subject}`;

/** In-memory Convex with the real schema and functions, its components and enforced limits. */
export function newTest() {
  const t = convexTest({ schema, modules, transactionLimits: true });
  workflowTest.register(t, "workflow");
  workpoolTest.register(t, "readers");
  return t;
}
export type T = ReturnType<typeof newTest>;
export const asUser = (t: T, subject: string) => t.withIdentity({ subject, issuer: ISSUER });

export type Role = "admin" | "analyst" | "reviewer";
export async function seed(t: T, members: Record<string, Role[]> = {}) {
  return t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "Test", createdAt: 0 });
    for (const [subject, roles] of Object.entries(members))
      await ctx.db.insert("memberships", {
        workspaceId,
        subject: tokenOf(subject),
        roles,
        active: true,
        createdAt: 0,
      });
    return workspaceId;
  });
}

/** Invented for tests. "Fixture Bio" is not a real company and example.org is a reserved domain. */
export const paper = (n: number, o: Partial<RawSource> = {}): RawSource => ({
  externalId: `W${n}`,
  provider: "openalex",
  sourceType: "publication",
  title: `Fixture paper ${n}`,
  content:
    "We ran virtual screening of 2 million compounds. Molecular docking with AutoDock Vina was used for triage. Molecular dynamics simulations were run with GROMACS. ADMET properties were predicted for lead optimization. The step is computationally expensive.",
  url: `https://example.org/paper-${n}`,
  publishedAt: "2025-06-01",
  attribution: "lead",
  ...o,
});

export const identity = (name: string, o: Record<string, unknown> = {}) => ({
  name,
  aliases: [],
  orgType: "biotech",
  disposition: "prospect" as const,
  dispositionReason: null,
  website: null,
  domain: null,
  openalexId: null,
  rorId: null,
  city: null,
  country: "US",
  worksCount: 40,
  topicWorks: 12,
  ...o,
});

export async function ingest(
  t: T,
  workspaceId: Id<"workspaces">,
  orgs: { identity: ReturnType<typeof identity>; sources: RawSource[] }[],
) {
  const runId = await t.run((ctx) =>
    ctx.db.insert("discoveryRuns", {
      ...emptyRun,
      workspaceId,
      kind: "snapshot",
      status: "running",
      config: {},
      total: orgs.length,
      actor: "test",
      startedAt: 0,
      finishedAt: null,
    }),
  );
  for (const o of orgs)
    await t.mutation(internal.ingest.ingestOrg, { runId, typeSource: "curated", ...o });
  await t.mutation(internal.ingest.finish, { runId, status: "completed" });
  return t.run(async (ctx) => ({
    run: await ctx.db.get(runId),
    orgs: await ctx.db.query("organizations").collect(),
  }));
}

export function stubFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const mock = vi.fn(async (input: unknown, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

/** Drives scheduled work until `done`. The workpool keeps a recurring timer, so "idle" never comes. */
export async function settle(t: T, done: () => Promise<boolean>, maxRounds = 200) {
  for (let i = 0; i < maxRounds; i++) {
    await t.finishInProgressScheduledFunctions();
    if (await done()) return;
    await vi.advanceTimersByTimeAsync(2_000);
  }
  throw new Error("settle: the work did not finish");
}
