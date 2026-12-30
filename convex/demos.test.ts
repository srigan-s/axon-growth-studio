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
import { api } from "./_generated/api";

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

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));
  works = [work(1, "Docking to a GPCR in cells."), work(2, "Soil samples from three farms.")];
  calls = [];
  stubFetch((url) => {
    calls.push(url);
    return works
      ? new Response(JSON.stringify({ meta: { count: works.length }, results: works }))
      : new Response("", { status: 404 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
