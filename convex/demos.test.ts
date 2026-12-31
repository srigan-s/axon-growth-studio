import type { WorkId } from "@convex-dev/workpool";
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
} from "../tests/convexSupport";
import { api, internal } from "./_generated/api";
import { messageFor } from "./lib/solutions";

// Every organization, person and paper below is invented.

const work = (n: number, text: string) => ({
  id: `https://openalex.org/W${n}`,
  doi: `https://example.org/${n}`,
  title: `Fixture paper ${n}`,
  publication_date: `2026-01-${10 + n}`,
  abstract_inverted_index: Object.fromEntries(text.split(" ").map((w, i) => [w, [i]])),
  authorships: [],
});
let works: unknown[] | null;
let calls: string[];
/** Answers calls to a model, when a test has one. */
let model: ((body: Asked | null, url: string) => Response | Promise<Response>) | null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));
  vi.stubEnv("LOCAL_MODEL_URL", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  works = [work(1, "Docking to a GPCR in cells."), work(2, "Soil samples from three farms.")];
  calls = [];
  model = null;
  stubFetch((url, init) => {
    if (model && /:3220|anthropic/.test(url))
      return model(init?.body ? JSON.parse(String(init.body)) : null, url);
    calls.push(url);
    return works
      ? new Response(JSON.stringify({ meta: { count: works.length }, results: works }))
      : new Response("", { status: 404 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"] });
  const { orgs } = await ingest(t, workspaceId, [
    { identity: identity("Fixture One Bio", { openalexId: "I1" }), sources: [paper(1)] },
    { identity: identity("Fixture Two Bio"), sources: [paper(2)] },
  ]);
  const idOf = (name: string) => {
    const org = orgs.find((o) => o.name === name);
    if (!org) throw new Error(`No ${name}`);
    return { workspaceId, organizationId: org._id };
  };
  const ana = asUser(t, "ana");
  const one = idOf("Fixture One Bio");
  const get = () => ana.query(api.demos.get, one);
  const settled = () => settle(t, async () => (await get()).check?.running === false);
  const read = async () => {
    await ana.mutation(api.demos.check, one);
    await settled();
    return get();
  };
  const research = async (fresh: boolean) => {
    await ana.mutation(api.research.start, { ...one, fresh, mode: "rules" });
    await settle(t, async () => {
      const org = await t.run((ctx) => ctx.db.get(one.organizationId));
      return org?.researchStatus !== "running";
    });
  };
  return { t, ana, one, two: idOf("Fixture Two Bio"), get, read, settled, research };
}

describe("finding a demo that fits an organization", () => {
  it("reads five years of papers and keeps only the sentences that count", async () => {
    const { t, get, read } = await setup();
    expect((await get()).matches.some((m) => m.key.startsWith("gpcr"))).toBe(false);
    const d = await read();
    expect(d.check).toMatchObject({ error: null, since: "2021-06-01" });
    expect(d.matches[0]).toMatchObject({
      key: "gpcr_rational_design",
      proof: { url: "https://example.org/1", quote: "Docking to a GPCR in cells." },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("from_publication_date:2021-06-01,to_publication_date:2026-06-01");
    const [row] = await t.run((ctx) => ctx.db.query("demoChecks").collect());
    expect(row?.found?.papers.map((p) => p.url)).toEqual(["https://example.org/1"]);
  });

  it("changes no claim or score", async () => {
    const { t, read } = await setup();
    const facts = () =>
      t.run(async (ctx) => [
        await ctx.db.query("claims").collect(),
        await ctx.db.query("assessments").collect(),
        await ctx.db.query("organizations").collect(),
      ]);
    const before = await facts();
    await read();
    expect(await facts()).toEqual(before);
  });

  it("keeps the last answer when a later read fails", async () => {
    const { read } = await setup();
    const before = await read();
    works = null;
    const after = await read();
    expect(after.check?.error).toBeTruthy();
    expect(after.check?.readAt).toBe(before.check?.readAt);
    expect(after.matches).toEqual(before.matches);
  });

  it("refuses a second read while one is running", async () => {
    const { ana, one } = await setup();
    await ana.mutation(api.demos.check, one);
    await expect(ana.mutation(api.demos.check, one)).rejects.toThrow("already being read");
  });

  it("still uses the stored sources of an organization with no paper record", async () => {
    const { ana, two } = await setup();
    const d = await ana.query(api.demos.get, two);
    expect(d).toMatchObject({ known: false, check: null });
    expect(d.matches.length).toBeGreaterThan(0);
    await expect(ana.mutation(api.demos.check, two)).rejects.toThrow("no paper record");
    expect(calls).toEqual([]);
  });

  it("lets a reviewer look, but not start a read", async () => {
    const { t, one } = await setup();
    const rev = asUser(t, "rev");
    expect((await rev.query(api.demos.get, one)).known).toBe(true);
    await expect(rev.mutation(api.demos.check, one)).rejects.toThrow("Insufficient role");
  });

  it("reads its papers with live research, but not again the same week", async () => {
    const { settled, research } = await setup();
    const reads = () => calls.filter((u) => u.includes("from_publication_date:2021-06-01")).length;
    await research(false);
    expect(reads()).toBe(0);
    await research(true);
    await settled();
    expect(reads()).toBe(1);
    await research(true);
    expect(reads()).toBe(1);
  });

  it("puts the demo in the message, which can still be sent for review", async () => {
    const { ana, one, read, research } = await setup();
    await read();
    await research(false);
    const draftId = await ana.mutation(api.outreach.create, {
      ...one,
      kind: "pilot_invitation",
      recipient: null,
      capabilityKey: "docking",
    });
    const draft = (await ana.query(api.organizations.get, one)).drafts.find(
      (d) => d._id === draftId,
    );
    expect(draft?.body).toContain("Axon doing work like this on a GPCR: https://axon.mirror");
    expect(draft?.issues).toEqual([]);
    await ana.mutation(api.outreach.submit, { workspaceId: one.workspaceId, draftId });
  });
});

interface Asked {
  system: string;
  messages: { content: unknown }[];
  tools?: unknown[];
  [option: string]: unknown;
}
const said = (...content: unknown[]) =>
  Response.json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "Fixture model",
    content,
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1_000, output_tokens: 100 },
  });
const uses = (name: string, input: unknown) => ({ type: "tool_use", id: "call_1", name, input });

/** A pretend model that searches, opens the first two papers and sees a receptor where it is named. */
const pretend =
  (asked: Asked[] = []) =>
  (body: Asked | null) => {
    if (!body) return Response.json({ data: [{ id: "Fixture model", type: "model" }] });
    asked.push(body);
    const paperOrTask = String(body.messages[0]?.content);
    if (body.tools)
      return said(
        [
          uses("search_papers", { queries: ["receptor", "antibody", "peptide", "RNA", "docking"] }),
          uses("open_papers", { papers: ["P1", "P2"] }),
        ][(body.messages.length - 1) / 2] ?? uses("finish", {}),
      );
    const text = body.system.includes("questions about it")
      ? paperOrTask.includes("orexin")
        ? '1. YES: "agonist of the orexin receptor"'
        : "1. NO"
      : paperOrTask.includes("OWN or MENTION")
        ? "OWN"
        : "YES";
    return said({ type: "text", text });
  };
const LOCAL = "http://127.0.0.1:3220";
/** With these there are too many papers to read all, so it has to search. */
const soil = Array.from({ length: 30 }, (_, i) => ({
  ...work(i + 20, "Soil samples from three farms."),
  publication_date: "2024-01-01",
}));

describe("having an AI agent pick the demo", () => {
  beforeEach(() => {
    // It never says that this is a GPCR, so a match on words can't see it.
    works = [
      work(11, "An agonist of the orexin receptor woke mice."),
      work(12, "Soil samples from three farms."),
    ];
  });

  it("shows its picks instead of a match on words, with how it looked", async () => {
    const { t, get, read } = await setup();
    expect(await read()).toMatchObject({ model: null, agent: null });
    expect((await get()).matches.some((m) => m.key.startsWith("gpcr"))).toBe(false);

    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    const asked: Asked[] = [];
    model = pretend(asked);
    expect(await get()).toMatchObject({ model: "local", agent: null });
    const d = await read();
    expect(d.check?.error).toBeNull();
    // Its stored source and the two papers.
    expect(d.agent).toMatchObject({ model: "Fixture model", local: true, papers: 3, read: 3 });
    expect(d.matches).toMatchObject([
      {
        key: "gpcr_rational_design",
        fit: "agent",
        proof: {
          url: "https://example.org/11",
          quote: "An agonist of the orexin receptor woke mice.",
          words: "agonist of the orexin receptor",
        },
      },
    ]);
    expect(d.agent?.trail.map((e) => e.kind)).toEqual(["paper", "paper", "paper"]);
    expect(d.agent?.trail).toContainEqual({
      kind: "paper",
      title: "Fixture paper 11",
      url: "https://example.org/11",
      checks: [{ about: "GPCRs", words: "agonist of the orexin receptor", no: null }],
    });
    // Nothing is thought out loud or paid for, and the steps are kept with the answer only.
    expect(asked.every((a) => "temperature" in a && Number(a.max_tokens) <= 600)).toBe(true);
    const [trails, usage] = await t.run(async (ctx) => [
      await ctx.db.query("demoTrails").collect(),
      await ctx.db.query("aiUsageEvents").collect(),
    ]);
    expect([trails, usage]).toEqual([[], []]);
  });

  it("puts its pick in a message waiting for review, but not in one a person edited", async () => {
    const { t, ana, one, read, research } = await setup();
    const { workspaceId, organizationId } = one;
    await research(false);
    const message = {
      kind: "pilot_invitation" as const,
      recipient: null,
      capabilityKey: "docking",
    };
    const write = () => ana.mutation(api.outreach.create, { ...one, ...message });
    const [waiting, edited] = [await write(), await write()];
    const look = (id: typeof waiting) =>
      t.run(async (ctx) => {
        const [org, draft] = [await ctx.db.get(organizationId), await ctx.db.get(id)];
        if (!org || !draft) throw new Error("It is gone.");
        return { draft, toWrite: await messageFor(ctx, org, message, draft) };
      });
    const before = await look(waiting);
    const { subject, body, contentHash } = before.draft;
    expect(body).toContain("Axon doing work like this: https://axon.mirror");
    // As if a model had already been paid to rewrite this one.
    await t.run((ctx) =>
      ctx.db.patch(waiting, { origin: "model", basis: before.toWrite?.about ?? null }),
    );
    await ana.mutation(api.outreach.submit, { workspaceId, draftId: waiting });
    await ana.mutation(api.outreach.edit, { workspaceId, draftId: edited, subject, body });

    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    model = pretend();
    await read();
    const { draft, toWrite } = await look(waiting);
    expect(draft.body).toContain("Axon doing work like this on a GPCR: https://axon.mirror");
    expect(draft).toMatchObject({ subject, status: "pending_review", origin: "model" });
    expect(toWrite).toBeNull();
    expect((await look(edited)).draft.body).toBe(body);

    // A reviewer who still has the old text open is told that it changed.
    const approve = (contentHash: string) =>
      asUser(t, "rev").mutation(api.outreach.decide, {
        workspaceId,
        draftId: waiting,
        decision: "approved",
        contentHash,
        note: null,
      });
    await expect(approve(contentHash)).rejects.toThrow("changed after you opened it");
    await approve(draft.contentHash);
  });

  it("can be followed while it works, by members only", async () => {
    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    works?.push(...soil);
    const { t, ana, one, read } = await setup();
    const answer = pretend();
    const seen: unknown[] = [];
    model = async (body) => {
      if (body) seen.push(await ana.query(api.demos.trail, one));
      return answer(body);
    };
    const { agent } = await read();
    // The searches that every team gets, then one in the model's own words.
    const first = { kind: "search", queries: { length: 9 } };
    expect(seen[0]).toMatchObject({ model: "Fixture model", papers: 33, trail: [first] });
    expect(agent?.trail).toMatchObject([
      first,
      { kind: "paper", title: "Fixture paper 11", checks: [{ about: "GPCRs" }] },
      { kind: "search", queries: [{ query: "receptor" }, { query: "RNA" }, { query: "docking" }] },
      { kind: "paper" },
    ]);
    expect(await ana.query(api.demos.trail, one)).toBeNull();
    await expect(asUser(t, "someone").query(api.demos.trail, one)).rejects.toThrow();
  });

  it("keeps what it found before when the model isn't running, and still reads the papers", async () => {
    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    const { read } = await setup();
    model = () => Promise.reject(new TypeError("fetch failed"));
    const first = await read();
    expect(first.check?.error).toContain("npm run model");
    expect(first).toMatchObject({ agent: null, check: { since: "2021-06-01" } });
    expect(first.matches.length).toBeGreaterThan(0);

    model = pretend();
    const good = await read();
    expect(good.check?.error).toBeNull();
    model = () => new Response("Loading model", { status: 503 });
    const after = await read();
    expect(after.check?.error).toContain("still loading");
    expect(after.agent).toEqual(good.agent);
    expect(after.matches).toEqual(good.matches);
  });

  it("only talks to a model on this computer", async () => {
    vi.stubEnv("LOCAL_MODEL_URL", "http://models.example.org:3220");
    const asked: Asked[] = [];
    model = pretend(asked);
    const { read } = await setup();
    expect(await read()).toMatchObject({ model: null, agent: null, check: { error: null } });
    expect(asked).toEqual([]);
  });

  it("looks through the stored sources of an organization with no paper record", async () => {
    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    model = pretend();
    const { t, ana, two } = await setup();
    const get = () => ana.query(api.demos.get, two);
    await ana.mutation(api.demos.check, two);
    await settle(t, async () => (await get()).check?.running === false);
    expect(await get()).toMatchObject({ known: false, matches: [], agent: { papers: 1, read: 1 } });
    expect(calls).toEqual([]);
  });

  it("runs with live research, but not again the same week", async () => {
    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    model = pretend();
    const { get, settled, research } = await setup();
    await research(true);
    await settled();
    const at = (await get()).agent?.at;
    expect(at).toBeTruthy();
    await research(true);
    expect((await get()).agent?.at).toBe(at);
  });

  it("frees a check that crashed, and ignores an answer that comes after that", async () => {
    vi.stubEnv("LOCAL_MODEL_URL", LOCAL);
    model = pretend();
    const { t, ana, one, get, read } = await setup();
    const good = await read();
    const [row] = await t.run((ctx) => ctx.db.query("demoChecks").collect());
    if (!row?.agent) throw new Error("No answer");
    const check = { id: row._id, startedAt: row.startedAt + 1 };
    await t.run((ctx) => ctx.db.patch(row._id, { running: true, startedAt: check.startedAt }));
    const end = (startedAt: number) =>
      t.mutation(internal.demos.closed, {
        workId: "work" as WorkId,
        context: { ...check, startedAt },
        result: { kind: "failed", error: "Out of memory" },
      });
    await end(row.startedAt);
    expect((await get()).check?.running).toBe(true);
    await end(check.startedAt);
    expect(await get()).toMatchObject({
      check: { running: false, error: "Reading its papers stopped before it was done." },
      agent: good.agent,
    });
    await t.mutation(internal.demos.finish, { ...check, agent: { ...row.agent, picks: [] } });
    expect((await get()).matches).toEqual(good.matches);
    await ana.mutation(api.demos.check, one);
  });
});

describe("having Claude pick the demo", () => {
  const ledger = async (t: Awaited<ReturnType<typeof setup>>["t"]) =>
    t.run(async (ctx) => ({
      budget: await ctx.db.query("aiBudget").first(),
      usage: await ctx.db.query("aiUsageEvents").collect(),
    }));
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    works = [work(11, "An agonist of the orexin receptor woke mice.")];
  });

  it("holds the most each call can cost, then charges what it did cost", async () => {
    const asked: Asked[] = [];
    const answer = pretend(asked);
    const { t, read } = await setup();
    const held: number[] = [];
    model = async (body, url) => {
      expect(url).toContain("https://api.anthropic.com/");
      held.push((await ledger(t)).budget?.reservedMicros ?? 0);
      return answer(body);
    };
    const d = await read();
    expect(d).toMatchObject({
      model: "claude",
      check: { error: null },
      agent: { model: "Claude Sonnet 5.5", local: false },
      matches: [{ key: "gpcr_rational_design" }],
    });
    expect(held.every((h) => h > 0)).toBe(true);
    const { budget, usage } = await ledger(t);
    expect(usage).toHaveLength(asked.length);
    expect(new Set(usage.map((u) => u.status))).toEqual(new Set(["settled"]));
    // 1,000 tokens in at $2 a million and 100 out at $10 a million.
    expect(budget).toMatchObject({
      reservedMicros: 0,
      spentMicros: asked.length * 3_000,
      realRunsStarted: 1,
    });
    // It refuses these two.
    expect(asked.some((a) => "temperature" in a || "tool_choice" in a)).toBe(false);
  });

  it("stops when the budget is used up, and keeps the last answer", async () => {
    const answer = pretend();
    model = answer;
    const { t, ana, one, read } = await setup();
    const good = await read();
    const leave = async (micros: number) =>
      t.run(async (ctx) => {
        const b = await ctx.db.query("aiBudget").first();
        if (b) await ctx.db.patch(b._id, { limitMicros: b.spentMicros + micros });
      });
    // Enough to begin, but reading its source and its paper takes all of it.
    await leave(160_000);
    let sent = 0;
    model = async (body) => {
      sent++;
      const usage = { input_tokens: 50_000, output_tokens: 100 };
      return Response.json({ ...(await answer(body).json()), usage });
    };
    const after = await read();
    expect(sent).toBe(2);
    expect(after.check?.error).toContain("budget is used up");
    expect(after.matches).toEqual(good.matches);
    expect((await ledger(t)).budget?.reservedMicros).toBe(0);
    await expect(ana.mutation(api.demos.check, one)).rejects.toThrow("budget is used up");
  });

  it("does not use it for research with the free rules", async () => {
    const asked: Asked[] = [];
    model = pretend(asked);
    const { settled, research } = await setup();
    await research(true);
    await settled();
    expect(asked).toEqual([]);
  });
});
