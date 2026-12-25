import { describe, expect, it } from "vitest";
import {
  CI_PRICE_TENTHS,
  canReserveCredits,
  creditsToTenths,
  RESERVE_TENTHS,
  settledTenths,
} from "../domain/people/credits";
import { HALTING, isUnexpectedCharge, parseJob } from "../domain/people/provider";
import { JANE_EMAIL, PHONE_DASH } from "./contactSamples";

const lead = (o: Record<string, unknown> = {}) => ({
  full_name: "Jane Roe",
  title: "Medical Director",
  organization: "Acme ACO",
  relationship_to_aco: "employee / formal ACO leader",
  profile_url: "https://www.linkedin.com/in/synthetic-jane-roe",
  source_urls: "https://acme.example/team",
  ...o,
});
const job = (o: Record<string, unknown> = {}, leads: unknown[] = [lead()]) => ({
  job_id: "job_1",
  status: "succeeded",
  charge_credits: 0.3,
  result: { leads, enrichment_confidence_score: 93 },
  ...o,
});

describe("parseJob (trust boundary)", () => {
  it("maps the allow-listed fields, accepts a string or an array of source URLs, ignores the rest", () => {
    const r = parseJob(
      job({}, [lead(), lead({ full_name: "Sam Poe", source_urls: ["https://a.example/x"] })]),
    );
    expect(r.kind).toBe("succeeded");
    if (r.kind !== "succeeded") return;
    expect(r.chargeTenths).toBe(3);
    expect(r.leads).toHaveLength(2);
    expect(r.leads[0]).toEqual({
      name: "Jane Roe",
      title: "Medical Director",
      organization: "Acme ACO",
      profileUrl: "https://www.linkedin.com/in/synthetic-jane-roe",
      sourceUrls: ["https://acme.example/team"],
    });
    expect(JSON.stringify(r)).not.toContain("formal ACO leader"); // relationship text is never carried
    expect(JSON.stringify(r)).not.toContain("93"); // job-level confidence is not carried
  });
  it("counts and drops contact-like keys without reading their values", () => {
    const r = parseJob(job({}, [lead({ email: JANE_EMAIL, phone_number: PHONE_DASH })]));
    expect(r).toMatchObject({ kind: "succeeded", droppedContactFields: 2 });
    expect(JSON.stringify(r)).not.toMatch(/jane@acme|555-010/);
  });
  it("rejects bad leads, caps at five, and tolerates null source URLs", () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      lead({ full_name: `Person Number${i}`, source_urls: null }),
    );
    const r = parseJob(job({}, [...many, null]));
    expect(r).toMatchObject({ kind: "succeeded", rejectedLeads: 4 });
    if (r.kind === "succeeded") expect(r.leads).toHaveLength(5);
  });
  it("reports running, failed and malformed jobs", () => {
    expect(parseJob({ job_id: "j", status: "running", next_poll_after: 3 })).toEqual({
      kind: "running",
      jobId: "j",
      nextPollAfterSec: 3,
    });
    expect(parseJob({ job_id: "j", status: "failed", charge_credits: 0 })).toEqual({
      kind: "failed",
      jobId: "j",
      chargeTenths: 0,
    });
    for (const bad of [
      null,
      "x",
      {},
      { job_id: 1, status: "ok" },
      { job_id: "j", status: "weird" },
      { job_id: "j", status: "succeeded" },
      { job_id: "j", status: "succeeded", result: { leads: "no" } },
    ]) {
      expect(parseJob(bad).kind).toBe("malformed");
    }
  });
  it("a missing or invalid charge is null, never zero", () => {
    expect(creditsToTenths(undefined)).toBeNull();
    expect(creditsToTenths(-1)).toBeNull();
    expect(creditsToTenths(Number.NaN)).toBeNull();
    expect(creditsToTenths(0.3)).toBe(3);
    expect(isUnexpectedCharge(CI_PRICE_TENTHS)).toBe(false);
    expect(isUnexpectedCharge(CI_PRICE_TENTHS + 1)).toBe(true);
    expect(
      HALTING.has("auth") &&
        HALTING.has("insufficient_credits") &&
        HALTING.has("unexpected_charge"),
    ).toBe(true);
    expect(HALTING.has("unavailable")).toBe(false);
  });
});

describe("credits", () => {
  it("live calls are disabled without a positive limit; the reservation must fit", () => {
    expect(canReserveCredits(null, RESERVE_TENTHS)).toEqual({ ok: false, reason: "live_disabled" });
    expect(
      canReserveCredits({ limitTenths: 0, spentTenths: 0, reservedTenths: 0 }, RESERVE_TENTHS),
    ).toEqual({ ok: false, reason: "live_disabled" });
    expect(
      canReserveCredits({ limitTenths: 10, spentTenths: 3, reservedTenths: 2 }, RESERVE_TENTHS),
    ).toEqual({ ok: true });
    expect(
      canReserveCredits({ limitTenths: 10, spentTenths: 3, reservedTenths: 3 }, RESERVE_TENTHS),
    ).toEqual({ ok: false, reason: "budget_exhausted" });
  });
  it("settlement: none is free, known is as reported, unknown is the full reservation", () => {
    expect(settledTenths({ kind: "none" }, 5)).toBe(0);
    expect(settledTenths({ kind: "known", tenths: 3 }, 5)).toBe(3);
    expect(settledTenths({ kind: "unknown" }, 5)).toBe(5);
  });
});
