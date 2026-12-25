import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  asUser,
  identity,
  ingest,
  newTest,
  paper,
  seed,
  settle,
  stubFetch,
  type T,
} from "../tests/convexSupport";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const broken = vi.hoisted(() => ({ on: false }));
vi.mock("../domain/sources/registries", async (load) => {
  const real = await load<typeof import("../domain/sources/registries")>();
  return {
    ...real,
    getNihGrants: (...a: Parameters<typeof real.getNihGrants>) =>
      broken.on
        ? Promise.resolve({ sources: [{ provider: "x", externalId: "1" }], contacts: [], found: 1 })
        : real.getNihGrants(...a),
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  broken.on = false;
  stubFetch(() => new Response("unavailable", { status: 404 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function studio(sources = [paper(1), paper(2), paper(3)]) {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"], root: ["admin"] });
  const { orgs } = await ingest(t, workspaceId, [
    { identity: identity("Fixture Bio", { openalexId: "I1" }), sources },
  ]);
  const organizationId = orgs[0]?._id as Id<"organizations">;
  return { t, workspaceId, organizationId, ana: asUser(t, "ana"), rev: asUser(t, "rev") };
}
const runOf = (t: T, id: Id<"researchRuns">) =>
  t.run(async (ctx) => {
    const run = await ctx.db.get(id);
    if (!run) throw new Error("missing run");
    const agents = await ctx.db
      .query("agentRuns")
      .withIndex("by_run", (q) => q.eq("runId", id))
      .collect();
    return { ...run, agents };
  });
const finished = (t: T, id: Id<"researchRuns">) => async () =>
  (await runOf(t, id)).status !== "running";

async function researched(fresh = false) {
  const s = await studio();
  const args = { workspaceId: s.workspaceId, organizationId: s.organizationId };
  const runId = await s.ana.mutation(api.research.start, { ...args, fresh, mode: "rules" });
  await settle(s.t, finished(s.t, runId));
  const get = () => s.ana.query(api.organizations.get, args);
  return { ...s, args, runId, get };
}
const firstDraft = async (s: Awaited<ReturnType<typeof researched>>) => {
  const d = (await s.get()).drafts[0];
  if (!d) throw new Error("no draft");
  return d;
};

describe("authorization", () => {
  it("refuses strangers, inactive members and the wrong role", async () => {
    const { t, workspaceId, organizationId, rev } = await studio();
    const args = { workspaceId, organizationId };
    await expect(t.query(api.organizations.get, args)).rejects.toThrow();
    await expect(asUser(t, "eve").query(api.organizations.get, args)).rejects.toThrow();
    await expect(
      rev.mutation(api.organizations.setShortlisted, { ...args, shortlisted: true }),
    ).rejects.toThrow();
    await t.run(async (ctx) => {
      for (const m of await ctx.db.query("memberships").collect())
        await ctx.db.patch(m._id, { active: false });
    });
    await expect(asUser(t, "ana").query(api.organizations.get, args)).rejects.toThrow();
  });

  it("does not reveal another workspace's organization", async () => {
    const { t, organizationId } = await studio();
    const other = await seed(t, { ana: ["admin"] });
    await expect(
      asUser(t, "ana").query(api.organizations.get, { workspaceId: other, organizationId }),
    ).rejects.toThrow();
  });
});

describe("ingestion", () => {
  it("adds nothing the second time and keeps tracking a person entered", async () => {
    const { t, workspaceId, organizationId, ana } = await studio();
    await ana.mutation(api.organizations.updateTracking, {
      workspaceId,
      organizationId,
      owner: "Sam",
      nextAction: null,
      followUpDate: null,
    });
    const again = await ingest(t, workspaceId, [
      {
        identity: identity("Fixture Bio, Inc.", { openalexId: "I1" }),
        sources: [paper(1), paper(2)],
      },
    ]);
    expect(again.orgs).toHaveLength(1);
    expect(again.orgs[0]?.owner).toBe("Sam");
    expect(await t.run((ctx) => ctx.db.query("sources").collect())).toHaveLength(3);
  });

  it("queues a look-alike for a person, and merging moves its evidence", async () => {
    const t = newTest();
    const workspaceId = await seed(t, { ana: ["analyst"] });
    const { orgs } = await ingest(t, workspaceId, [
      { identity: identity("Fixture Bio", { openalexId: "I1" }), sources: [paper(1)] },
      {
        identity: identity("Fixture Bio (Japan)", { openalexId: "I2", country: "JP" }),
        sources: [paper(2)],
      },
    ]);
    expect(orgs).toHaveLength(2);
    const ana = asUser(t, "ana");
    const [pair] = await ana.query(api.organizations.mergeCandidates, { workspaceId });
    if (!pair) throw new Error("nothing queued");
    const merge = { workspaceId, candidateId: pair._id, keep: pair.a.id };
    await ana.mutation(api.organizations.decideMerge, merge);
    const list = await ana.query(api.organizations.list, { workspaceId });
    expect(list.map((o) => [o._id, o.sourceCount])).toEqual([[pair.a.id, 2]]);
    await expect(ana.mutation(api.organizations.decideMerge, merge)).rejects.toThrow("already");
  });

  it("refuses to add a duplicate or an internal website by hand", async () => {
    const { workspaceId, ana } = await studio();
    const add = (name: string, website: string) =>
      ana.mutation(api.organizations.add, { workspaceId, name, website, orgType: "biotech" });
    await expect(add("Another Lab", "http://localhost:8080")).rejects.toThrow("public website");
    const id = await add("Another Lab", "another-lab.org");
    await expect(add("Another Lab", "another-lab.org")).rejects.toThrow("already in the directory");
    const { org } = await ana.query(api.organizations.get, { workspaceId, organizationId: id });
    expect(org).toMatchObject({ observedFit: null, coverage: 0 });
  });
});

describe("discovery batches", () => {
  it("does not show the same organization twice", async () => {
    const { workspaceId, ana } = await studio();
    const strategyId = await ana.mutation(api.strategies.save, {
      workspaceId,
      strategyId: null,
      name: "Everything",
      description: "",
      config: {},
    });
    const picks = async () => {
      const id = await ana.mutation(api.strategies.runBatch, { workspaceId, strategyId });
      const runs = await ana.query(api.ingest.runs, { workspaceId });
      return runs.find((r) => r._id === id)?.picks.filter((p) => p.reason === "exploration").length;
    };
    expect(await picks()).toBe(1);
    expect(await picks()).toBe(0);
  });
});

describe("research", () => {
  it("runs seven agents, cites every eligible claim and stops at human review", async () => {
    const s = await researched();
    const run = await runOf(s.t, s.runId);
    expect(run.status).toBe("completed");
    expect(run.agents.map((a) => a.status)).toEqual([
      ...Array(6).fill("completed"),
      "awaiting_review",
    ]);
    const d = await s.get();
    expect(d.org.stage).toBe("research_completed");
    const stored = await s.t.run((ctx) => ctx.db.query("sources").collect());
    const eligible = d.claims.filter((c) => c.status === "eligible");
    expect(eligible.length).toBeGreaterThan(5);
    for (const c of eligible)
      expect(stored.find((x) => x.key === c.sourceId)?.content).toContain(c.excerpt);
    expect(d.proposal?.sections).toHaveLength(18);
    expect(d.drafts.map((x) => x.status)).toEqual(["pending_review"]);
    expect(run.costMicros).toBe(0);
  });

  it("keeps a team's value numbers through new research, without changing any score", async () => {
    const s = await researched();
    const [o] = (await s.get()).opportunities;
    if (!o) throw new Error("no opportunity");
    expect(o.value).toBeUndefined();
    const { workspaceId } = s.args;
    const value = { runsPerMonth: 10, hoursPerRun: 5, shareLow: 10, shareHigh: 30, hourlyRate: 80 };
    const args = { workspaceId, opportunityId: o._id, value };
    await expect(s.rev.mutation(api.outreach.setValue, args)).rejects.toThrow();
    await expect(
      s.ana.mutation(api.outreach.setValue, { ...args, value: { ...value, shareLow: 40 } }),
    ).rejects.toThrow("low share");
    await s.ana.mutation(api.outreach.setValue, args);
    const again = { ...s.args, fresh: false, mode: "rules" as const };
    const runId = await s.ana.mutation(api.research.start, again);
    await settle(s.t, finished(s.t, runId));
    const same = async () =>
      (await s.get()).opportunities.find((x) => x.capabilityKey === o.capabilityKey);
    const after = await same();
    expect(after).toMatchObject({ value, score: o.score });
    if (!after) return;
    await s.ana.mutation(api.outreach.setValue, {
      workspaceId,
      opportunityId: after._id,
      value: null,
    });
    expect((await same())?.value).toBeUndefined();
  });

  it("records unreachable sources as warnings and keeps the stored evidence", async () => {
    const s = await researched(true);
    const run = await runOf(s.t, s.runId);
    expect(run.status).toBe("completed");
    expect(run.warnings.join()).toContain("Europe PMC could not be read");
    expect(run.fitAfter).toBe(run.fitBefore);
  });

  it("stops after bounded retries, then resumes without repeating finished agents", async () => {
    const s = await studio();
    broken.on = true;
    const args = { workspaceId: s.workspaceId, organizationId: s.organizationId };
    const runId = await s.ana.mutation(api.research.start, { ...args, fresh: true, mode: "rules" });
    await expect(
      s.ana.mutation(api.research.start, { ...args, fresh: true, mode: "rules" }),
    ).rejects.toThrow("already running");
    await settle(s.t, finished(s.t, runId));
    const failed = await runOf(s.t, runId);
    expect(failed.status).toBe("failed");
    expect(failed.agents.map((a) => [a.status, a.attempts]).slice(0, 4)).toEqual([
      ["completed", 1],
      ["completed", 1],
      ["failed", 4],
      ["cancelled", 0],
    ]);
    broken.on = false;
    await s.ana.mutation(api.research.retry, { workspaceId: s.workspaceId, runId });
    await settle(s.t, finished(s.t, runId));
    const done = await runOf(s.t, runId);
    expect(done.status).toBe("completed");
    expect(done.agents.map((a) => a.attempts)).toEqual([1, 1, 5, 1, 1, 1, 1]);
  });

  it("cancels at once and lets the organization be researched again", async () => {
    const s = await studio();
    const args = { workspaceId: s.workspaceId, organizationId: s.organizationId };
    const runId = await s.ana.mutation(api.research.start, {
      ...args,
      fresh: false,
      mode: "rules",
    });
    await s.ana.mutation(api.research.cancel, { workspaceId: s.workspaceId, runId });
    await vi.advanceTimersByTimeAsync(10_000);
    await s.t.finishInProgressScheduledFunctions();
    const run = await runOf(s.t, runId);
    expect(run.status).toBe("cancelled");
    expect(run.agents.every((a) => a.status === "cancelled")).toBe(true);
    const next = await s.ana.mutation(api.research.start, { ...args, fresh: false, mode: "rules" });
    await settle(s.t, finished(s.t, next));
    expect((await runOf(s.t, next)).status).toBe("completed");
  });

  it("rewrites only its own undecided draft, never one a person touched", async () => {
    const s = await researched();
    const again = async () => {
      const id = await s.ana.mutation(api.research.start, {
        ...s.args,
        fresh: false,
        mode: "rules",
      });
      await settle(s.t, finished(s.t, id));
      return (await s.get()).drafts;
    };
    const d = await firstDraft(s);
    expect((await again()).map((x) => x._id)).toEqual([d._id]);
    await s.ana.mutation(api.outreach.edit, {
      workspaceId: s.workspaceId,
      draftId: d._id,
      subject: d.subject,
      body: `${d.body}\nMy own line.`,
    });
    const after = await again();
    expect(after).toHaveLength(1);
    expect(after[0]?.body).toContain("My own line.");
  });

  it("withdraws its own draft when the organization is no longer a prospect", async () => {
    const s = await researched();
    const d = await firstDraft(s);
    await s.t.run((ctx) => ctx.db.patch(s.organizationId, { disposition: "potential_competitor" }));
    const id = await s.ana.mutation(api.research.start, { ...s.args, fresh: false, mode: "rules" });
    await settle(s.t, finished(s.t, id));
    const after = await firstDraft(s);
    expect(after).toMatchObject({ _id: d._id, status: "rejected" });
    expect(after.reviewNote).toContain("Withdrawn by the research agent");
  });
});

describe("outreach approval", () => {
  it("needs a reviewer, the exact text read, and approval before export", async () => {
    const s = await researched();
    const d = await firstDraft(s);
    const { workspaceId } = s;
    const approve = {
      workspaceId,
      draftId: d._id,
      decision: "approved" as const,
      contentHash: d.contentHash,
      note: null,
    };
    await expect(s.ana.mutation(api.outreach.decide, approve)).rejects.toThrow();
    await expect(
      s.ana.mutation(api.outreach.markExported, { workspaceId, draftId: d._id }),
    ).rejects.toThrow("approved");
    await s.ana.mutation(api.outreach.edit, {
      workspaceId,
      draftId: d._id,
      subject: `${d.subject}?`,
      body: d.body,
    });
    await s.ana.mutation(api.outreach.submit, { workspaceId, draftId: d._id });
    await expect(s.rev.mutation(api.outreach.decide, approve)).rejects.toThrow("changed");
    const now = await firstDraft(s);
    await s.rev.mutation(api.outreach.decide, { ...approve, contentHash: now.contentHash });
    const done = await s.get();
    expect(done.org.stage).toBe("outreach_approved");
    expect(done.approvals[0]).toMatchObject({ decision: "approved", body: d.body });
    await s.ana.mutation(api.outreach.markExported, { workspaceId, draftId: d._id });
    expect((await firstDraft(s)).status).toBe("exported");
  });

  it("blocks unsupported promises and asks for a reason when rejecting", async () => {
    const s = await researched();
    const d = await firstDraft(s);
    const base = { workspaceId: s.workspaceId, draftId: d._id };
    await expect(
      s.rev.mutation(api.outreach.decide, {
        ...base,
        decision: "rejected",
        contentHash: d.contentHash,
        note: " ",
      }),
    ).rejects.toThrow("change");
    await s.ana.mutation(api.outreach.edit, {
      ...base,
      subject: d.subject,
      body: `${d.body}\nAxon is guaranteed to cut your costs by 50%.`,
    });
    await expect(s.ana.mutation(api.outreach.submit, base)).rejects.toThrow("Fix this first");
  });

  it("accepts only sourced recipients and won't fake the approved stage", async () => {
    const s = await researched();
    await expect(
      s.ana.mutation(api.outreach.create, {
        ...s.args,
        kind: "introduction",
        recipient: "Invented Person",
        capabilityKey: null,
      }),
    ).rejects.toThrow("sourced contacts");
    await expect(
      s.ana.mutation(api.organizations.setStage, {
        ...s.args,
        stage: "outreach_approved",
        note: null,
      }),
    ).rejects.toThrow("Approve");
  });
});

describe("proposal versions", () => {
  it("refuses an edit made against an old version", async () => {
    const s = await researched();
    const p = (await s.get()).proposal;
    if (!p) throw new Error("no proposal");
    const edit = { ...s.args, version: p.version, key: p.sections[0]?.key as string, body: "Mine" };
    await s.ana.mutation(api.outreach.editProposalSection, edit);
    await expect(s.ana.mutation(api.outreach.editProposalSection, edit)).rejects.toThrow("newer");
    expect((await s.get()).proposal).toMatchObject({ version: p.version + 1, origin: "edited" });
  });
});

describe("AI budget", () => {
  it("refuses model mode without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const s = await studio();
    await expect(
      s.ana.mutation(api.research.start, {
        workspaceId: s.workspaceId,
        organizationId: s.organizationId,
        fresh: false,
        mode: "model",
      }),
    ).rejects.toThrow("ANTHROPIC_API_KEY");
  });

  it("holds the worst case, charges it once when the outcome is unknown, and stops at the limit", async () => {
    const s = await researched();
    const agentRunId = (await runOf(s.t, s.runId)).agents[1]?._id as Id<"agentRuns">;
    const usageId = await s.t.mutation(internal.budget.reserve, { agentRunId });
    if (!usageId) throw new Error("no hold");
    const row = () => s.t.run((ctx) => ctx.db.query("aiBudget").first());
    const held = (await row())?.reservedMicros ?? 0;
    expect(held).toBeGreaterThan(0);
    await s.t.mutation(internal.budget.settle, { usageId, usage: null });
    await s.t.mutation(internal.budget.settle, { usageId, usage: null });
    expect(await row()).toMatchObject({ reservedMicros: 0, spentMicros: held });
    await s.t.run(async (ctx) => {
      const b = await ctx.db.query("aiBudget").first();
      if (b) await ctx.db.patch(b._id, { limitMicros: held });
    });
    expect(await s.t.mutation(internal.budget.reserve, { agentRunId })).toBeNull();
  });
});
