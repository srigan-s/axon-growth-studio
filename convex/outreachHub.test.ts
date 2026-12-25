/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVAL_CHECK_LIMIT } from "../domain/outreach/hubStatus";
import {
  asUser,
  newTest,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  type T,
} from "../tests/convexSupport";
import { fixtureBytes } from "../tests/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("./enrichmentRead", async (importOriginal) => {
  const real = await importOriginal<typeof import("./enrichmentRead")>();
  return {
    ...real,
    loadEnrichment: (...args: Parameters<typeof real.loadEnrichment>) => {
      loads.count += 1;
      return real.loadEnrichment(...args);
    },
  };
});

// 27 organizations with drafts, newest first by number. The newest 25 (n = 3..27) are evaluated;
// n = 1 and 2 fall outside the bounded evaluation window.
const COUNT = 27;
const CURRENT = 27; // approval matches the draft and the current evidence
const EDITED = 26; // approved v1, then a newer v2 with different text
const OLD_EVIDENCE = 25; // approval recorded against different evidence
const REVOKED = 24;
const NO_APPROVAL = 23;
const OUTSIDE_WITH_APPROVAL = 1; // has a current approval but is outside the window
const OUTSIDE_NO_APPROVAL = 2;

let t: T;
let workspaceId: Id<"workspaces">;
const orgs = new Map<number, Id<"organizations">>();

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => okBytes(fixtureBytes())),
  );
  t = newTest();
  workspaceId = await seedWorkspace(t);
  await seedMember(t, workspaceId, "admin1", ["admin", "analyst", "reviewer"]);
  await runImport(t, workspaceId, fixtureBytes());
  const rows = await t.run((ctx) => ctx.db.query("organizations").take(COUNT));
  rows.forEach((o, i) => {
    orgs.set(i + 1, o._id);
  });
  // The current evidence fingerprint is whatever the server computes for an organization with no
  // research; read it through the real query rather than re-deriving it here.
  const probe = await asUser(t, "admin1").query(api.outreach.getForOrganization, {
    workspaceId,
    organizationId: orgs.get(1) as Id<"organizations">,
  });
  const fingerprint = probe.fingerprint;
  await t.run(async (ctx) => {
    const runId = await ctx.db.insert("researchRuns", {
      workspaceId,
      organizationId: orgs.get(1) as Id<"organizations">,
      externalId: "X",
      status: "failed",
      mode: "live",
      model: "m",
      createdBy: "x",
      reservedMicros: 0,
      costMicros: 0,
      startedAt: 1,
    });
    const draft = async (n: number, version: number, hash: string, createdAt: number) =>
      ctx.db.insert("outreachDrafts", {
        workspaceId,
        organizationId: orgs.get(n) as Id<"organizations">,
        researchRunId: runId,
        version,
        source: "model",
        content: { subject: "s", body: "b", discoveryQuestions: ["q"] },
        contentHash: hash,
        createdBy: "x",
        costMicros: 0,
        createdAt,
      });
    const approve = (
      n: number,
      draftId: Id<"outreachDrafts">,
      contentHash: string,
      fp: string,
      revokedAt?: number,
    ) =>
      ctx.db.insert("approvals", {
        workspaceId,
        organizationId: orgs.get(n) as Id<"organizations">,
        draftId,
        contentHash,
        fingerprint: fp,
        briefMarkdown: "b",
        briefHash: "bh",
        approvedBy: "x",
        approvedAt: 50_000 + n,
        ...(revokedAt === undefined ? {} : { revokedAt }),
      });
    for (let n = 1; n <= COUNT; n++) {
      const at = 10_000 + n * 10;
      const d = await draft(n, 1, `hash-${n}`, at);
      if (n === CURRENT || n === OUTSIDE_WITH_APPROVAL)
        await approve(n, d, `hash-${n}`, fingerprint);
      if (n === OLD_EVIDENCE) await approve(n, d, `hash-${n}`, "an-older-fingerprint");
      if (n === REVOKED) await approve(n, d, `hash-${n}`, fingerprint, 60_000);
      if (n === EDITED) {
        await approve(n, d, `hash-${n}`, fingerprint);
        await draft(n, 2, `hash-${n}-edited`, at + 5);
      }
    }
  });
  loads.count = 0;
}, 60_000); // imports the 511-organization fixture and seeds 27 drafts: slow under CPU load

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const hub = () => asUser(t, "admin1").query(api.workspaceViews.outreachHub, { workspaceId });
const byNumber = async () => {
  const data = await hub();
  const ids = new Map([...orgs].map(([n, id]) => [String(id), n]));
  return {
    data,
    state: new Map(data.drafts.map((d) => [ids.get(String(d.organizationId)) as number, d])),
  };
};

describe("workspaceViews.outreachHub", () => {
  it("returns the authoritative approval state for each evaluated draft", async () => {
    const { state } = await byNumber();
    expect(state.get(CURRENT)?.approval).toBe("approved");
    expect(state.get(EDITED)?.approval).toBe("stale"); // edited after approval
    expect(state.get(EDITED)?.version).toBe(2);
    expect(state.get(OLD_EVIDENCE)?.approval).toBe("stale"); // evidence changed
    expect(state.get(REVOKED)?.approval).toBe("none");
    expect(state.get(NO_APPROVAL)?.approval).toBe("none");
  });

  it("with more organizations than the bound, never reports unevaluated drafts as approved", async () => {
    const { data, state } = await byNumber();
    expect(data.drafts).toHaveLength(COUNT);
    expect(data.checked).toBe(APPROVAL_CHECK_LIMIT);
    expect(data.truncated).toBe(true);
    // Outside the window: unchecked even when a current approval exists. Missing is never approved.
    expect(state.get(OUTSIDE_WITH_APPROVAL)?.approval).toBe("unchecked");
    expect(state.get(OUTSIDE_NO_APPROVAL)?.approval).toBe("unchecked");
    expect(data.drafts.filter((d) => d.approval === "unchecked")).toHaveLength(
      COUNT - APPROVAL_CHECK_LIMIT,
    );
    expect(data.drafts.filter((d) => d.approval === "approved")).toHaveLength(1);
  });

  it("reads the enrichment once and stays within bounded work", async () => {
    await hub();
    expect(loads.count).toBe(1);
  });

  it("agrees with the overview counts for the same evaluated organizations", async () => {
    const overview = await asUser(t, "admin1").query(api.workspaceViews.overview, { workspaceId });
    expect(overview.outreachCoverage).toEqual({ checked: APPROVAL_CHECK_LIMIT, truncated: true });
    expect(overview.approved).toBe(1);
    expect(overview.pending).toHaveLength(APPROVAL_CHECK_LIMIT - 1);
  });

  it("is isolated to the caller's workspace and members", async () => {
    const other = await seedWorkspace(t, "Other");
    await seedMember(t, other, "other1", ["admin"]);
    await runImport(t, other, fixtureBytes());
    const empty = await asUser(t, "other1").query(api.workspaceViews.outreachHub, {
      workspaceId: other,
    });
    expect(empty).toEqual({ drafts: [], checked: 0, truncated: false });
    await expect(
      asUser(t, "other1").query(api.workspaceViews.outreachHub, { workspaceId }),
    ).rejects.toThrow();
  });

  it("omits a draft whose organization record is missing instead of showing it approved", async () => {
    const ghost = orgs.get(NO_APPROVAL) as Id<"organizations">;
    await t.run((ctx) => ctx.db.delete(ghost));
    const { data } = await byNumber();
    expect(data.drafts.some((d) => d.organizationId === ghost)).toBe(false);
  });
});
