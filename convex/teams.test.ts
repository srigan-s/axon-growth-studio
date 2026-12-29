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

const work = (n: number, ids: string[]) => ({
  id: `https://openalex.org/W${n}`,
  doi: `https://example.org/${n}`,
  title: `Fixture paper ${n}`,
  publication_date: `2026-01-${10 + n}`,
  abstract_inverted_index: { Molecular: [0], docking: [1] },
  authorships: ids.map((id) => ({
    author: { id: `https://openalex.org/${id}`, display_name: `Fixture ${id}` },
    institutions: [{ id: "https://openalex.org/I1", lineage: ["https://openalex.org/I1"] }],
  })),
});
let works: unknown[] | null;
let calls: string[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));
  works = [work(1, ["A1", "A2", "A3"]), work(2, ["A1", "A2", "A3"])];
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
  const row = async () => (await ana.query(api.teams.get, one)).row;
  const read = async () => {
    await ana.mutation(api.teams.check, one);
    await settle(t, async () => (await row())?.running === false);
    return row();
  };
  return { t, ana, one, two: idOf("Fixture Two Bio"), row, read };
}

describe("finding an organization's teams", () => {
  it("reads the last three years of papers and stores the teams", async () => {
    const { read } = await setup();
    const row = await read();
    expect(row?.found).toMatchObject({ papers: 2, total: 2, since: "2023-06-01", others: 0 });
    expect(row?.found?.teams).toMatchObject([{ people: 3, papers: 2, matching: 2 }]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("from_publication_date:2023-06-01,to_publication_date:2026-06-01");
  });

  it("keeps the last answer when a later read fails", async () => {
    const { read } = await setup();
    const before = await read();
    works = null;
    const after = await read();
    expect(after?.error).toBeTruthy();
    expect(after?.found).toEqual(before?.found);
    expect(after?.readAt).toBe(before?.readAt);
  });

  it("refuses a second read while one is running", async () => {
    const { ana, one } = await setup();
    await ana.mutation(api.teams.check, one);
    await expect(ana.mutation(api.teams.check, one)).rejects.toThrow("already being read");
  });

  it("says an organization with no paper record is unknown, and reads nothing", async () => {
    const { ana, two } = await setup();
    expect(await ana.query(api.teams.get, two)).toEqual({ known: false, row: null });
    await expect(ana.mutation(api.teams.check, two)).rejects.toThrow("no paper record");
    expect(calls).toEqual([]);
  });

  it("lets a reviewer look, but not start a read", async () => {
    const { t, one } = await setup();
    const rev = asUser(t, "rev");
    expect(await rev.query(api.teams.get, one)).toEqual({ known: true, row: null });
    await expect(rev.mutation(api.teams.check, one)).rejects.toThrow("Insufficient role");
  });
});
