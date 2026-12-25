import { type Billing, CI_PRICE_TENTHS, creditsToTenths } from "./credits";
import { isContactKey, type SanitizedLead, sanitizeProviderLead } from "./sanitize";
import { LIMITS } from "./types";

/** Provider contract and the typed trust boundary for Sixtyfour Company Intelligence responses. No I/O. */

export type FailureCode =
  | "not_configured"
  | "auth"
  | "insufficient_credits"
  | "validation"
  | "rate_limited"
  | "unavailable"
  | "timed_out"
  | "job_failed"
  | "unexpected_charge"
  | "malformed_response";

/** Failures that stop the rest of a batch. */
export const HALTING: ReadonlySet<FailureCode> = new Set([
  "auth",
  "insufficient_credits",
  "unexpected_charge",
]);

export type ProviderOutcome =
  | {
      ok: true;
      jobId: string;
      billing: { kind: "known"; tenths: number };
      leads: SanitizedLead[];
      rejectedLeads: number;
      droppedContactFields: number;
    }
  | { ok: false; code: FailureCode; billing: Billing; jobId?: string };

export type DiscoverInput = {
  organization: { externalId: string; name: string; reportingUrl: string | null };
  /** Stable per run, so any re-submission of the same run maps to the same provider job. */
  idempotencyKey: string;
};

export interface LeadershipProvider {
  discover(input: DiscoverInput): Promise<ProviderOutcome>;
}

export type JobView =
  | { kind: "running"; jobId: string; nextPollAfterSec: number | null }
  | {
      kind: "succeeded";
      jobId: string;
      chargeTenths: number | null;
      leads: SanitizedLead[];
      rejectedLeads: number;
      droppedContactFields: number;
    }
  | { kind: "failed"; jobId: string; chargeTenths: number | null }
  | { kind: "malformed" };

const RUNNING = new Set(["queued", "running", "pending", "processing"]);
const SUCCEEDED = new Set(["succeeded", "completed", "complete", "success"]);
const FAILED = new Set(["failed", "error", "cancelled", "canceled"]);

const asRecord = (x: unknown): Record<string, unknown> | null =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;

/**
 * Validates one job body (HTTP 200 or 202). Allow-list only: `full_name`, `title`, `organization`,
 * `profile_url`, `source_urls` are read; everything else (including relationship text and confidence)
 * is ignored, and contact-like keys are counted and dropped. Never throws on provider content.
 */
export function parseJob(body: unknown): JobView {
  const job = asRecord(body);
  if (!job || typeof job.job_id !== "string" || typeof job.status !== "string") {
    return { kind: "malformed" };
  }
  const jobId = job.job_id.slice(0, 120);
  const status = job.status.toLowerCase();
  const chargeTenths = creditsToTenths(job.charge_credits);
  if (RUNNING.has(status)) {
    const next = typeof job.next_poll_after === "number" ? job.next_poll_after : null;
    return { kind: "running", jobId, nextPollAfterSec: next !== null && next >= 0 ? next : null };
  }
  if (FAILED.has(status)) return { kind: "failed", jobId, chargeTenths };
  if (!SUCCEEDED.has(status)) return { kind: "malformed" };
  const result = asRecord(job.result);
  if (!result || !Array.isArray(result.leads)) return { kind: "malformed" };
  const leads: SanitizedLead[] = [];
  let rejectedLeads = Math.max(0, result.leads.length - LIMITS.maxLeadsPerRun);
  let droppedContactFields = 0;
  for (const raw of result.leads.slice(0, LIMITS.maxLeadsPerRun)) {
    const rec = asRecord(raw);
    if (!rec) {
      rejectedLeads++;
      continue;
    }
    droppedContactFields += Object.keys(rec).filter(isContactKey).length;
    const urls = Array.isArray(rec.source_urls)
      ? rec.source_urls
      : typeof rec.source_urls === "string"
        ? [rec.source_urls]
        : [];
    const cleaned = sanitizeProviderLead({
      name: rec.full_name,
      title: rec.title,
      organization: rec.organization,
      profileUrl: rec.profile_url,
      sourceUrls: urls,
    });
    if (cleaned.ok) leads.push(cleaned.lead);
    else rejectedLeads++;
  }
  return { kind: "succeeded", jobId, chargeTenths, leads, rejectedLeads, droppedContactFields };
}

/** True when the reported charge exceeds the tier price (D38: stop the batch, never retry). */
export const isUnexpectedCharge = (tenths: number): boolean => tenths > CI_PRICE_TENTHS;
