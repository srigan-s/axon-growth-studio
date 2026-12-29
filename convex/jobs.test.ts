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
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

// Every organization, address and job post below is invented.
vi.mock("../data/job-boards.json", () => ({
  default: {
    checkedOn: "2026-06-01",
    boards: [
      {
        orgs: ["one.example.org", "I2"],
        careers: "https://one.example.org/careers",
        reader: "greenhouse",
        board: "fixture-one",
      },
      { orgs: ["three.example.org"], careers: "https://three.example.org/jobs", why: "no_list" },
      {
        orgs: ["four.example.org"],
        careers: "https://four.example.org/careers",
        reader: "lever",
        board: "fixture-four",
      },
    ],
  },
}));

const NOW = new Date("2026-06-01T00:00:00Z");
const job = (n: number, title: string) => ({
  title,
  absolute_url: `https://boards.example.org/${n}`,
  location: { name: "Basel" },
  first_published: "2026-05-20T00:00:00Z",
  content: "You will run molecular dynamics with GROMACS every day.",
});
let board: { status: number; jobs: unknown[] };
let calls: string[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  board = { status: 200, jobs: [job(1, "Computational Chemist"), job(2, "Accountant")] };
  calls = [];
  stubFetch((url) => {
    calls.push(url);
    if (url.includes("greenhouse"))
      return new Response(JSON.stringify({ jobs: board.jobs }), { status: board.status });
    return new Response("", { status: 404 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"] });
  const { orgs } = await ingest(
    t,
    workspaceId,
    ["One", "Two", "Three", "Four"].map((n, i) => ({
      // The second is listed by its OpenAlex id, and shares the first one's board.
      identity: identity(`Fixture ${n} Bio`, {
        openalexId: `I${i + 1}`,
        domain: n === "Two" ? null : `${n.toLowerCase()}.example.org`,
      }),
      sources: [paper(i + 1)],
    })),
  );
  const id = (n: string) => orgs.find((o) => o.name.includes(n))?._id as Id<"organizations">;
  const ana = asUser(t, "ana");
  const row = async (n: string) =>
    (await ana.query(api.jobs.get, { workspaceId, organizationId: id(n) })).row;
  return { t, workspaceId, ana, id, row };
}
const finished = (t: T) =>
  settle(t, async () => {
    const runs = await t.run((ctx) => ctx.db.query("jobRuns").collect());
    return runs.every((r) => r.status !== "running");
  });

describe("reading the job boards", () => {
  it("reads a shared board once, says why others can't be read, and keeps a failure apart", async () => {
    const { t, workspaceId, ana, row } = await setup();
    expect(await ana.mutation(api.jobs.check, { workspaceId })).toBe(2);
    await expect(ana.mutation(api.jobs.check, { workspaceId })).rejects.toThrow(/already/);
    await finished(t);

    expect(calls.filter((u) => u.includes("greenhouse"))).toHaveLength(1);
    expect(await row("One")).toMatchObject({
      status: "read",
      open: 2,
      partial: false,
      url: "https://one.example.org/careers",
      jobs: [{ title: "Computational Chemist", kind: "core", tools: ["gromacs"], foundAt: null }],
    });
    expect(await row("Three")).toMatchObject({ status: "unread", why: "no_list", open: null });
    expect(await row("Four")).toMatchObject({ status: "failed", open: null, readAt: null });

    const { run, boards, posts } = await ana.query(api.jobs.list, { workspaceId });
    expect(run).toMatchObject({ status: "done", total: 2, left: 0 });
    expect(boards.filter((b) => b.core === 1)).toHaveLength(2);
    expect(posts).toMatchObject([{ title: "Computational Chemist", orgs: { length: 2 } }]);
  });

  it("marks posts a later check finds first, and keeps the last answer when a check fails", async () => {
    const { t, workspaceId, ana, id, row } = await setup();
    const organizationId = id("One");
    const check = async () => {
      await ana.mutation(api.jobs.check, { workspaceId, organizationId });
      await finished(t);
    };
    await check();
    vi.setSystemTime(new Date("2026-06-08T00:00:00Z"));
    board.jobs = [job(1, "Computational Chemist"), job(3, "Protein Design Scientist")];
    await check();
    const later = (await row("One"))?.jobs ?? [];
    expect(later.map((j) => [j.title, j.foundAt !== null])).toEqual([
      ["Computational Chemist", false],
      ["Protein Design Scientist", true],
    ]);

    board = { status: 500, jobs: [] };
    await check();
    expect(await row("One")).toMatchObject({ status: "read", jobs: later });
    expect((await row("One"))?.error).toBeTruthy();

    // Only what has no good answer is read again.
    board = { status: 200, jobs: [] };
    calls = [];
    await ana.mutation(api.jobs.check, { workspaceId, missing: true });
    await finished(t);
    expect(calls.some((u) => u.includes("greenhouse"))).toBe(true);
    expect(await row("One")).toMatchObject({ status: "read", open: 0, jobs: [], error: null });
    // The second shares that board but had never been read, so both now have an answer.
    expect(await row("Two")).toMatchObject({ status: "read", open: 0 });
  });

  it("stops when asked, and can carry on later", async () => {
    const { t, workspaceId, ana } = await setup();
    await ana.mutation(api.jobs.check, { workspaceId });
    await ana.mutation(api.jobs.stop, { workspaceId });
    await expect(ana.mutation(api.jobs.stop, { workspaceId })).rejects.toThrow(/No job boards/);
    expect((await ana.query(api.jobs.list, { workspaceId })).run?.status).toBe("stopped");
    expect(await ana.mutation(api.jobs.check, { workspaceId, missing: true })).toBe(2);
    await finished(t);
    expect((await ana.query(api.jobs.list, { workspaceId })).run?.status).toBe("done");
  });

  it("lets reviewers look but not start a check, and hides other workspaces", async () => {
    const { t, workspaceId, id } = await setup();
    const rev = asUser(t, "rev");
    await expect(rev.mutation(api.jobs.check, { workspaceId })).rejects.toThrow(/FORBIDDEN/);
    await expect(rev.mutation(api.jobs.stop, { workspaceId })).rejects.toThrow(/FORBIDDEN/);
    expect((await rev.query(api.jobs.list, { workspaceId })).boards).toEqual([]);
    const other = await seed(t, { bo: ["admin"] });
    const bo = asUser(t, "bo");
    await expect(bo.query(api.jobs.list, { workspaceId })).rejects.toThrow(/NOT_FOUND/);
    await expect(
      bo.mutation(api.jobs.check, { workspaceId: other, organizationId: id("One") }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});
