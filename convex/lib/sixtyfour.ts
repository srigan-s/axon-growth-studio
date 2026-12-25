import type { Billing } from "../../domain/people/credits";
import {
  type DiscoverInput,
  type FailureCode,
  isUnexpectedCharge,
  type JobView,
  type LeadershipProvider,
  type ProviderOutcome,
  parseJob,
} from "../../domain/people/provider";

const BASE = "https://api.sixtyfour.ai";
const WAIT_SECONDS = 20;
const MAX_POLL_GAP_MS = 5_000;
const TOTAL_CAP_MS = 90_000;
const REQUEST_TIMEOUT_MS = 40_000;

export type SixtyfourDeps = {
  apiKey: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const fail = (code: FailureCode, billing: Billing, jobId?: string): ProviderOutcome => ({
  ok: false,
  code,
  billing,
  ...(jobId ? { jobId } : {}),
});

/** Body shape tested in the feasibility run: micro tier, people only, no contact fields requested. */
export function requestBody(input: DiscoverInput): Record<string, unknown> {
  const { name, externalId, reportingUrl } = input.organization;
  return {
    company: {
      name,
      ...(reportingUrl ? { website: reportingUrl } : {}),
      description: `Medicare Shared Savings Program ACO (CMS ID ${externalId})`,
    },
    tier: "micro",
    fields: {},
    find_people: true,
    people_focus_prompt: `Up to 3 current leaders of this accountable care organization (${name}): one executive (CEO, President or Executive Director), one operational (population health, care management, ACO operations or value-based care) and one clinical (CMO, medical director or clinical quality). Prefer people employed by or formally leading the ACO itself; if a person is only at a parent, sponsor or management company, say so explicitly. Do not return email addresses or phone numbers.`,
    people_fields: {
      full_name: "Full name",
      title: "Current professional title",
      organization: "Current employer exactly as stated in the source",
      relationship_to_aco: `Relationship to ${name}: employee, board member, sponsor or parent company, management company, or unclear`,
      profile_url: "Public professional profile URL, if available",
      source_urls: "Source URLs supporting name, title and employer",
    },
    field_confidence: true,
    wait_seconds: WAIT_SECONDS,
  };
}

/**
 * Sixtyfour Company Intelligence over plain fetch. No retries here: a retry is a possible second
 * charge, so every ambiguous outcome is reported with `billing: unknown` and charged at the reservation.
 * Refusals (401, 402, 422, 429) are not assumed free either: the documentation is silent on billing.
 * The API key is read by the caller and never logged or returned.
 */
export function sixtyfourProvider(deps: SixtyfourDeps): LeadershipProvider {
  const doFetch = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  const headers = { "x-api-key": deps.apiKey, "content-type": "application/json" };

  async function call(url: string, init: RequestInit): Promise<Response | "network"> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await doFetch(url, { ...init, signal: controller.signal });
    } catch {
      return "network";
    } finally {
      clearTimeout(timer);
    }
  }

  // The provider documentation does not say whether a refused call (401, 402, 422, 429) is billed, so a
  // refusal is NOT assumed free: billing is "unknown" and is charged at the reservation. Only a call that
  // was never made (no key configured) is known to cost nothing, and that is decided by the caller.
  const rejected = (status: number): ProviderOutcome | null => {
    const unknown = { kind: "unknown" } as const;
    if (status === 401 || status === 403) return fail("auth", unknown);
    if (status === 402) return fail("insufficient_credits", unknown);
    if (status === 400 || status === 422) return fail("validation", unknown);
    if (status === 429) return fail("rate_limited", unknown);
    return null;
  };

  const view = async (res: Response): Promise<JobView> => {
    try {
      return parseJob(await res.json());
    } catch {
      return { kind: "malformed" };
    }
  };

  return {
    async discover(input) {
      const started = now();
      const first = await call(`${BASE}/v1/companies/intelligence`, {
        method: "POST",
        headers: { ...headers, "idempotency-key": input.idempotencyKey },
        body: JSON.stringify(requestBody(input)),
      });
      if (first === "network") return fail("unavailable", { kind: "unknown" });
      if (first.status !== 200 && first.status !== 202) {
        const refusal = rejected(first.status);
        if (refusal) return refusal;
        return fail("unavailable", { kind: "unknown" });
      }
      let job = await view(first);
      let jobId = job.kind === "malformed" ? undefined : job.jobId;
      while (job.kind === "running") {
        if (now() - started >= TOTAL_CAP_MS) return fail("timed_out", { kind: "unknown" }, jobId);
        const gap = Math.min((job.nextPollAfterSec ?? 2) * 1000, MAX_POLL_GAP_MS);
        await sleep(gap);
        const res = await call(`${BASE}/v1/jobs/${encodeURIComponent(job.jobId)}`, {
          method: "GET",
          headers: { "x-api-key": deps.apiKey },
        });
        if (res === "network") return fail("unavailable", { kind: "unknown" }, jobId);
        if (res.status !== 200 && res.status !== 202) {
          // The job was already accepted, so billing stays unknown even if the poll itself is refused.
          const refusal = rejected(res.status);
          return fail(
            refusal && !refusal.ok ? refusal.code : "unavailable",
            { kind: "unknown" },
            jobId,
          );
        }
        job = await view(res);
        jobId = job.kind === "malformed" ? jobId : job.jobId;
      }
      if (job.kind === "malformed") return fail("malformed_response", { kind: "unknown" }, jobId);
      if (job.kind === "failed") {
        return fail(
          "job_failed",
          job.chargeTenths === null
            ? { kind: "unknown" }
            : { kind: "known", tenths: job.chargeTenths },
          job.jobId,
        );
      }
      if (job.chargeTenths === null)
        return fail("malformed_response", { kind: "unknown" }, job.jobId);
      if (isUnexpectedCharge(job.chargeTenths)) {
        return fail("unexpected_charge", { kind: "known", tenths: job.chargeTenths }, job.jobId);
      }
      return {
        ok: true,
        jobId: job.jobId,
        billing: { kind: "known", tenths: job.chargeTenths },
        leads: job.leads,
        rejectedLeads: job.rejectedLeads,
        droppedContactFields: job.droppedContactFields,
      };
    },
  };
}
