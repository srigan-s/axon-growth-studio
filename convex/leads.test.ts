import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  asUser,
  identity,
  ingest,
  newTest,
  paper,
  seed,
  settle,
  type T,
} from "../tests/convexSupport";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const NOW = new Date("2026-06-01T00:00:00Z");
const sure = (n = 90) => ({
  confidence: n,
  justification: "Stated.",
  sources: ["https://example.org/news"],
});
/** Shaped like the documented reply. Fixture names only. */
const result = {
  hiring: true,
  hiring_detail: "Open role for a computational chemist",
  funding: true,
  funding_detail: "Raised a round",
  funding_date: "2026-03-01",
  leadership: false,
  investment: null,
  leads: [
    {
      name: "Ada Fixture",
      title: "Head of Chemistry",
      email: "ada@example.org",
      phone: "none",
      linkedin: "https://example.org/ada",
      score: 8,
    },
  ],
  enrichment_field_confidence: {
    hiring: sure(),
    funding: sure(),
    funding_date: sure(),
    leadership: sure(),
    investment: null,
  },
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const job = (status: string, r: unknown = null) => ({
  job_id: "job_1",
  status,
  result: r,
  next_poll_after: 5,
});

let calls: { url: string; init: RequestInit }[] = [];
const service = (...replies: (() => Response)[]) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return (replies.length > 1 ? replies.shift() : replies[0])?.() ?? reply(500, {});
    }),
  );
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  calls = [];
  service(() => reply(500, {}));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup(count = 1) {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"] });
  const { orgs } = await ingest(
    t,
    workspaceId,
    Array.from({ length: count }, (_, i) => ({
      identity: identity(`Fixture ${"ABCDEFGHIJKLMNOP"[i]} Bio`, {
        openalexId: `I${i}`,
        website: `https://f${i}.example.org`,
      }),
      sources: [paper(i + 1)],
    })),
  );
  const organizationId = orgs[0]?._id as Id<"organizations">;
  return { t, workspaceId, organizationId, ana: asUser(t, "ana"), rev: asUser(t, "rev") };
}
const rows = (t: T) => t.run((ctx) => ctx.db.query("warmth").collect());
const idle = (t: T) => async () => (await rows(t)).every((r) => r.status !== "running");

describe("sample mode, with no key", () => {
  it("labels every result, calls nothing and leaves fit and contacts alone", async () => {
    const { t, workspaceId, ana } = await setup(12);
    const before = await t.run((ctx) => ctx.db.query("organizations").collect());
    expect(await ana.mutation(api.leads.check, { workspaceId })).toBe(10);
    await expect(ana.mutation(api.leads.check, { workspaceId })).rejects.toThrow("already running");
    await settle(t, idle(t));
    const list = await ana.query(api.leads.list, { workspaceId });
    expect(list).toMatchObject({ live: false, checked: 10, next: 2, credits: 0, failed: 0 });
    expect(list.leads.every((l) => l.sample)).toBe(true);
    for (const r of await rows(t)) {
      for (const s of r.signals)
        if (s.key !== "people" && s.detail) expect(s.detail).toMatch(/^Sample:/);
      for (const p of r.people) expect(p.name).toBe("Sample contact");
    }
    expect(calls).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("organizations").collect())).toEqual(before);
    expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toHaveLength(0);
  });

  it("needs an analyst or admin", async () => {
    const { workspaceId, rev } = await setup();
    await expect(rev.mutation(api.leads.check, { workspaceId })).rejects.toThrow("role");
  });
});

describe("live mode", () => {
  beforeEach(() => vi.stubEnv("SIXTYFOUR_API_KEY", "test-key"));
  const run = async (count = 1) => {
    const s = await setup(count);
    const args = { workspaceId: s.workspaceId, organizationId: s.organizationId };
    await s.ana.mutation(api.leads.check, args);
    await settle(s.t, idle(s.t));
    return { ...s, args, row: (await rows(s.t))[0] };
  };

  it("starts one job, waits for it and keeps no email or phone", async () => {
    service(
      () => reply(202, job("queued")),
      () => reply(200, job("running")),
      () => reply(200, job("succeeded", result)),
    );
    const { row } = await run();
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.sixtyfour.ai/v1/companies/intelligence",
      "https://api.sixtyfour.ai/v1/jobs/job_1",
      "https://api.sixtyfour.ai/v1/jobs/job_1",
    ]);
    expect(calls[0]?.init.headers).toMatchObject({
      "x-api-key": "test-key",
      "idempotency-key": row?._id,
    });
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({
      company: { name: "Fixture A Bio", website: "https://f0.example.org", location: "US" },
      tier: "low",
      find_people: true,
      field_confidence: true,
    });
    // 30 hiring + 25 funding + 10 person
    expect(row).toMatchObject({ status: "done", sample: false, score: 65 });
    expect(JSON.stringify(row)).not.toContain("ada@example.org");
  });

  it("retries a dropped start with the same idempotency key", async () => {
    service(
      () => reply(503, {}),
      () => reply(200, job("succeeded", result)),
    );
    const { row } = await run();
    const keys = calls.map((c) => (c.init.headers as Record<string, string>)["idempotency-key"]);
    expect(keys).toEqual([row?._id, row?._id]);
    expect(row?.status).toBe("done");
  });

  it.each([
    [() => reply(401, {}), "API key"],
    [() => reply(402, {}), "out of credits"],
    [() => reply(200, job("failed")), "could not finish"],
    [() => reply(200, { nope: 1 }), "could not read"],
    [() => reply(200, job("succeeded", { enrichment_notes: "Declined: no" })), "declined"],
    [
      () =>
        new Response(null, { status: 302, headers: { location: "https://api.sixtyfour.ai/x" } }),
      "refused",
    ],
  ])("explains failure %#", async (answer, message) => {
    service(answer);
    const { row } = await run();
    expect(row).toMatchObject({ status: "failed", score: null });
    expect(row?.error).toContain(message);
    expect(calls).toHaveLength(1);
  });

  it("hides samples once a key is set, and keeps real results when it is removed", async () => {
    vi.stubEnv("SIXTYFOUR_API_KEY", "");
    const { t, ana, args, workspaceId } = await run();
    vi.stubEnv("SIXTYFOUR_API_KEY", "test-key");
    expect(await ana.query(api.leads.list, { workspaceId })).toMatchObject({
      checked: 0,
      next: 1,
      credits: 1,
    });
    service(() => reply(200, job("succeeded", result)));
    await ana.mutation(api.leads.check, { workspaceId });
    await settle(t, idle(t));
    expect((await rows(t)).map((r) => r.sample)).toEqual([false]);
    vi.stubEnv("SIXTYFOUR_API_KEY", "");
    await expect(ana.mutation(api.leads.check, args)).rejects.toThrow("real result");
  });
});
