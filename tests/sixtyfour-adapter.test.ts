import { describe, expect, it } from "vitest";
import { requestBody, sixtyfourProvider } from "../convex/lib/sixtyfour";

const INPUT = {
  organization: {
    externalId: "A9999",
    name: "Test ACO",
    reportingUrl: "https://aco.example/reporting",
  },
  idempotencyKey: "batch-key-123:org1",
};
const ok = (over: Record<string, unknown> = {}, status = 200) =>
  new Response(
    JSON.stringify({
      job_id: "job_1",
      status: "succeeded",
      charge_credits: 0.3,
      result: {
        leads: [
          {
            full_name: "Jane Roe",
            title: "Medical Director",
            organization: "Test ACO",
            source_urls: "https://aco.example/team",
          },
        ],
      },
      ...over,
    }),
    { status },
  );

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
};
function harness(responses: (Response | "network")[]) {
  const calls: Call[] = [];
  let clock = 0;
  const provider = sixtyfourProvider({
    apiKey: "test-key-not-real",
    fetchImpl: (async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: init?.body as string | undefined,
      });
      const next = responses.shift();
      if (next === undefined || next === "network") throw new Error("network");
      return next;
    }) as typeof fetch,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  });
  return { provider, calls };
}

describe("sixtyfour adapter", () => {
  it("sends the idempotency key and api key, the micro tier, and requests no contact fields", async () => {
    const { provider, calls } = harness([ok()]);
    const out = await provider.discover(INPUT);
    expect(out).toMatchObject({ ok: true, jobId: "job_1", billing: { kind: "known", tenths: 3 } });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers["idempotency-key"]).toBe("batch-key-123:org1");
    expect(calls[0]?.headers["x-api-key"]).toBe("test-key-not-real");
    const body = JSON.parse(calls[0]?.body ?? "{}");
    expect(body.tier).toBe("micro");
    expect(JSON.stringify(Object.keys(body.people_fields))).not.toMatch(/mail|phone|mobile|tel/i);
    expect(requestBody(INPUT).find_people).toBe(true);
  });
  it("polls a running job, honoring next_poll_after, then returns the result", async () => {
    const { provider, calls } = harness([
      ok(
        { status: "running", result: undefined, charge_credits: undefined, next_poll_after: 2 },
        202,
      ),
      ok(),
    ]);
    const out = await provider.discover(INPUT);
    expect(out.ok).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET"]);
    expect(calls[1]?.url).toContain("/v1/jobs/job_1");
  });
  it.each([
    [401, "auth", "unknown"],
    [402, "insufficient_credits", "unknown"],
    [422, "validation", "unknown"],
    [429, "rate_limited", "unknown"],
    [500, "unavailable", "unknown"],
    [503, "unavailable", "unknown"],
  ] as const)(
    "HTTP %i maps to %s with %s billing, and is never retried",
    async (status, code, billing) => {
      const { provider, calls } = harness([new Response("{}", { status }), ok()]);
      const out = await provider.discover(INPUT);
      expect(out).toMatchObject({ ok: false, code, billing: { kind: billing } });
      expect(calls).toHaveLength(1);
    },
  );
  it("a network failure is ambiguous (unknown billing) and is not retried", async () => {
    const { provider, calls } = harness(["network", ok()]);
    expect(await provider.discover(INPUT)).toMatchObject({
      ok: false,
      code: "unavailable",
      billing: { kind: "unknown" },
    });
    expect(calls).toHaveLength(1);
  });
  it("a job still running past the cap times out with unknown billing and keeps the job id", async () => {
    const running = () =>
      ok(
        { status: "running", result: undefined, charge_credits: undefined, next_poll_after: 5 },
        202,
      );
    const { provider } = harness(Array.from({ length: 40 }, running));
    expect(await provider.discover(INPUT)).toMatchObject({
      ok: false,
      code: "timed_out",
      jobId: "job_1",
      billing: { kind: "unknown" },
    });
  });
  it("a refused poll after acceptance stays ambiguous, not free", async () => {
    const { provider } = harness([
      ok({ status: "running", result: undefined, charge_credits: undefined }, 202),
      new Response("{}", { status: 401 }),
    ]);
    expect(await provider.discover(INPUT)).toMatchObject({
      ok: false,
      code: "auth",
      jobId: "job_1",
      billing: { kind: "unknown" },
    });
  });
  it("a failed job uses the reported charge, else is ambiguous", async () => {
    expect(
      await harness([ok({ status: "failed", charge_credits: 0 })]).provider.discover(INPUT),
    ).toMatchObject({ code: "job_failed", billing: { kind: "known", tenths: 0 } });
    expect(
      await harness([ok({ status: "failed", charge_credits: undefined })]).provider.discover(INPUT),
    ).toMatchObject({ code: "job_failed", billing: { kind: "unknown" } });
  });
  it("a charge above the tier price stops the batch and is charged as reported", async () => {
    expect(await harness([ok({ charge_credits: 0.5 })]).provider.discover(INPUT)).toMatchObject({
      ok: false,
      code: "unexpected_charge",
      billing: { kind: "known", tenths: 5 },
    });
  });
  it("a success without a charge, or a malformed body, is ambiguous", async () => {
    expect(
      await harness([ok({ charge_credits: undefined })]).provider.discover(INPUT),
    ).toMatchObject({ code: "malformed_response", billing: { kind: "unknown" } });
    expect(
      await harness([new Response("not json", { status: 200 })]).provider.discover(INPUT),
    ).toMatchObject({ code: "malformed_response", billing: { kind: "unknown" } });
  });
});
