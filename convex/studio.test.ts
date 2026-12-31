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
  vi.stubEnv("OPENAI_API_KEY", "");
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

/** Work the word search can't see: it says "conformers" in other words. */
const SHAPES = "We also looked at the shapes each ligand can take.";
const withShapes = [
  paper(1, { content: `${paper(1).content} ${SHAPES}` }),
  paper(2),
  paper(3, { provider: "website", sourceType: "website", attribution: "owner", content: SHAPES }),
  paper(4, { provider: "nih_reporter", sourceType: "grant", content: SHAPES }),
];
const ABOUT = "Fixture Bio is a small company that designs medicines on a computer.";
const NOTE = "Their papers show the work well. Their budget is unknown, so ask about that first.";
const QUESTION = "Who decides which of the shapes each ligand can take you look at next?";
const LINE = "It looks at the shapes each ligand can take, which is why I am writing.";

const lines = (prompt: string) =>
  prompt.split("\n").flatMap((l) => (l.startsWith("{") ? [JSON.parse(l)] : []));
const reading = (about: string) => (prompt: string) => ({
  about,
  claims: lines(prompt).flatMap((r) =>
    r.text?.includes(SHAPES)
      ? { source_id: r.source_id, claim_type: "workflow", claim_key: "conformers", excerpt: SHAPES }
      : [],
  ),
});

/** Answers as OpenAI would. Every call costs $0.003. `web` answers for the other sites, which are down otherwise. */
function fakeOpenAi(
  change: Record<string, (prompt: string) => unknown> = {},
  web: (url: string) => unknown = () => null,
) {
  vi.stubEnv("OPENAI_API_KEY", "test");
  const answers: Record<string, (prompt: string) => unknown> = {
    claims: reading(ABOUT),
    second_look: (prompt) => ({
      verdicts: lines(prompt).map(({ id, kind }) => ({
        id,
        verdict: kind === "website" ? "passing_mention" : "supported",
      })),
    }),
    fit_note: () => ({ note: NOTE }),
    questions: () => ({ questions: [QUESTION] }),
    message: (prompt) => {
      const [, subject, body] =
        /^Draft subject\n(.*)\n\nDraft message\n([\s\S]*)\n\nQuotes from/.exec(prompt) ?? [];
      return { subject, body: body?.replace("\n\n", `\n\n${LINE} `) };
    },
    ...change,
  };
  const asked: string[] = [];
  stubFetch((url, init) => {
    if (!url.startsWith("https://api.openai.com/")) {
      const page = web(url);
      return page ? Response.json(page) : new Response("unavailable", { status: 404 });
    }
    const { input, text } = JSON.parse(String(init?.body));
    asked.push(text.format.name);
    const answer = JSON.stringify(answers[text.format.name]?.(input[1].content));
    return Response.json({
      status: "completed",
      output: [{ content: [{ type: "output_text", text: answer }] }],
      usage: { input_tokens: 1_000, output_tokens: 100 },
    });
  });
  return asked;
}
const EACH_ONCE = ["claims", "claims", "claims", "fit_note", "message", "questions", "second_look"];

describe("research with AI", () => {
  async function withAi(fresh = false, sources = withShapes) {
    const s = await studio(sources);
    const args = { workspaceId: s.workspaceId, organizationId: s.organizationId };
    const again = async (mode?: "rules") => {
      const runId = await s.ana.mutation(api.research.start, {
        ...args,
        fresh,
        ...(mode ? { mode } : {}),
      });
      await settle(s.t, finished(s.t, runId));
      return runOf(s.t, runId);
    };
    return {
      ...s,
      args,
      again,
      run: await again(),
      get: () => s.ana.query(api.organizations.get, args),
    };
  }

  it("asks each agent once, and uses only what the checks let through", async () => {
    const asked = fakeOpenAi();
    const s = await withAi();
    expect(s.run).toMatchObject({ status: "completed", mode: "model", costMicros: 7 * 3_000 });
    expect(asked.toSorted()).toEqual(EACH_ONCE);
    expect(s.run.agents.map((a) => a.costMicros)).toEqual(Array(7).fill(3_000));
    const d = await s.get();
    const kind = new Map(d.sources.map((x) => [x.key, x.sourceType]));
    const added = d.claims.filter((c) => c.claimKey === "conformers");
    // The second look refused the one from the website, so it was never stored.
    expect(added.map((c) => kind.get(c.sourceId)).toSorted()).toEqual(["grant", "publication"]);
    expect(d.org.about?.text).toBe(ABOUT);
    expect(d.assessment?.note?.text).toBe(NOTE);
    expect(d.opportunities[0]?.validate[0]).toBe(QUESTION);
    expect(d.drafts[0]).toMatchObject({ origin: "model", status: "pending_review" });
    expect(d.drafts[0]?.body).toContain(LINE);
  });

  it("says who they are from the public registry when their website can't be read", async () => {
    let given = "";
    const asked = fakeOpenAi(
      {
        claims: (prompt) => {
          if (prompt.startsWith("Facts")) given = prompt;
          return reading(ABOUT)(prompt);
        },
      },
      (url) =>
        url.startsWith("https://api.openalex.org/institutions")
          ? {
              results: [
                {
                  id: "https://openalex.org/I1",
                  display_name: "Fixture Bio",
                  topics: [{ display_name: "Kinase inhibitors", count: 12 }],
                },
              ],
            }
          : url.startsWith("https://api.openalex.org/") && { meta: { count: 3 }, results: [] },
    );
    const s = await withAi(
      true,
      withShapes.filter((x) => x.sourceType !== "website"),
    );
    expect(asked.toSorted()).toEqual(EACH_ONCE);
    expect(given).toContain("Kinase inhibitors");
    expect(given).not.toContain("Records");
    expect((await s.get()).org.about?.text).toBe(ABOUT);
  });

  it("keeps the AI's work through a run with rules only", async () => {
    fakeOpenAi();
    const s = await withAi();
    const before = await s.get();
    expect(await s.again("rules")).toMatchObject({ status: "completed", costMicros: 0 });
    const after = await s.get();
    expect(after.org.observedFit).toBe(before.org.observedFit);
    expect(after.claims).toHaveLength(before.claims.length);
    expect(after.org.about?.text).toBe(ABOUT);
    expect(after.assessment?.note?.text).toBe(NOTE);
    expect(after.drafts[0]?.body).toBe(before.drafts[0]?.body);
    // Nothing changed, so there is no new score and no new brief.
    expect(after.history).toHaveLength(before.history.length);
    expect(after.proposalVersions).toHaveLength(before.proposalVersions.length);
  });

  it("drops a claim it once confirmed only after a clear no", async () => {
    fakeOpenAi();
    const s = await withAi();
    const left = async () =>
      (await s.get()).claims.filter((c) => c.claimKey === "conformers").length;
    fakeOpenAi({ second_look: () => "Sorry" });
    await s.again();
    expect(await left()).toBe(2);
    fakeOpenAi({
      second_look: () => ({ verdicts: [1, 2, 3].map((id) => ({ id, verdict: "someone_else" })) }),
    });
    await s.again();
    expect(await left()).toBe(0);
  });

  it("drops wording that breaks the checks and goes on with its rules", async () => {
    fakeOpenAi({
      claims: reading("They ran 480 trials last year, more than any other company."),
      second_look: () => "Sorry",
      fit_note: () => ({ note: "They would save 480 hours a year, so they are sure to buy it." }),
      questions: () => ({ questions: ["Tell me about your biggest problem."] }),
      message: () => ({ subject: "Hello", body: "Axon is guaranteed to work for you." }),
    });
    const s = await withAi();
    expect(s.run.status).toBe("completed");
    const d = await s.get();
    expect(d.claims.filter((c) => c.claimKey === "conformers")).toEqual([]);
    expect(d.org.about ?? null).toBeNull();
    expect(d.assessment?.note ?? null).toBeNull();
    expect(d.opportunities[0]?.written ?? null).toBeNull();
    expect(d.drafts[0]?.origin).toBe("rules");
    expect(
      s.run.agents
        .at(-1)
        ?.steps.map((x) => x.text)
        .join(),
    ).toContain("did not pass the checks, so it was not used");
  });

  it("says so and goes on with its rules when OpenAI refuses, at no cost", async () => {
    fakeOpenAi();
    stubFetch(() => new Response("no", { status: 401 }));
    const s = await withAi();
    expect(s.run).toMatchObject({ status: "completed", costMicros: 0 });
    expect(s.run.warnings.join()).toContain("(401), so rules were used instead");
    expect((await s.get()).drafts[0]?.origin).toBe("rules");
  });

  it("never pays an agent's question twice, even when the agent starts again", async () => {
    const asked = fakeOpenAi();
    broken.on = true;
    const s = await withAi(true);
    expect(s.run.status).toBe("failed");
    broken.on = false;
    await s.ana.mutation(api.research.retry, { workspaceId: s.workspaceId, runId: s.run._id });
    await settle(s.t, finished(s.t, s.run._id));
    expect((await runOf(s.t, s.run._id)).status).toBe("completed");
    expect(asked.toSorted()).toEqual(EACH_ONCE);
  });

  it("goes back to rules, and says why, once the limit on AI runs is reached", async () => {
    const asked = fakeOpenAi();
    const s = await withAi();
    asked.length = 0;
    await s.t.run(async (ctx) => {
      const b = await ctx.db.query("aiBudget").first();
      if (b) await ctx.db.patch(b._id, { realRunsLimit: 1 });
    });
    const run = await s.again();
    expect(run).toMatchObject({ status: "completed", mode: "rules" });
    expect(run.warnings.join()).toContain("limit on AI runs has been reached");
    expect(asked).toEqual([]);
  });
});

describe("AI budget", () => {
  it("refuses model mode without a key", async () => {
    const s = await studio();
    await expect(
      s.ana.mutation(api.research.start, {
        workspaceId: s.workspaceId,
        organizationId: s.organizationId,
        fresh: false,
        mode: "model",
      }),
    ).rejects.toThrow("OPENAI_API_KEY");
  });

  it("holds the worst case, charges it once when the outcome is unknown, and stops at the limit", async () => {
    const s = await researched();
    const agentRunId = (await runOf(s.t, s.runId)).agents[1]?._id as Id<"agentRuns">;
    const hold = { agentRunId, micros: 1_000 };
    const usageId = await s.t.mutation(internal.budget.reserve, hold);
    if (!usageId) throw new Error("no hold");
    const row = () => s.t.run((ctx) => ctx.db.query("aiBudget").first());
    const held = (await row())?.reservedMicros ?? 0;
    expect(held).toBe(hold.micros);
    await s.t.mutation(internal.budget.settle, { usageId, usage: null });
    await s.t.mutation(internal.budget.settle, { usageId, usage: null });
    expect(await row()).toMatchObject({ reservedMicros: 0, spentMicros: held });
    await s.t.run(async (ctx) => {
      const b = await ctx.db.query("aiBudget").first();
      if (b) await ctx.db.patch(b._id, { limitMicros: held });
    });
    expect(await s.t.mutation(internal.budget.reserve, hold)).toBeNull();
  });
});
