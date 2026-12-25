import { z } from "zod";
import {
  isRecent,
  MIN_CONFIDENCE,
  RECENT_MONTHS,
  type Signal,
  type SignalKey,
  WARMTH_SIGNALS,
  warmthScore,
} from "../warmth";
import { fetchBounded, PermanentFetchError } from "./fetchBounded";

/** Sixtyfour Company Intelligence: https://docs.sixtyfour.ai/api-reference/endpoint/company-intelligence */
const HOST = "api.sixtyfour.ai";
export const CREDITS_PER_ORG = 1;
const MAX_PEOPLE = 3;

export interface Company {
  name: string;
  website: string | null;
  location: string | null;
}
export interface Person {
  name: string;
  title: string;
  profile: string | null;
  location: string | null;
}
export interface Lead {
  score: number | null;
  signals: Signal[];
  people: Person[];
}

type TimingKey = Exclude<SignalKey, "people">;
const QUESTIONS: Record<TimingKey, string> = {
  hiring:
    "Does the company have an open role right now for a computational chemist, molecular modeler, cheminformatician or similar?",
  funding: `Did the company announce a financing round, grant or major partnership payment in the last ${RECENT_MONTHS} months?`,
  leadership: `Did a new head of R&D, discovery, chemistry or computational science start in the last ${RECENT_MONTHS} months?`,
  investment: `Did the company announce spending on computational or AI tools for drug discovery in the last ${RECENT_MONTHS} months?`,
};
const TIMING = Object.keys(QUESTIONS) as TimingKey[];

export const requestBody = (company: Company) => ({
  company: {
    name: company.name,
    ...(company.website ? { website: company.website } : {}),
    ...(company.location ? { location: company.location } : {}),
  },
  tier: "low",
  fields: Object.fromEntries(
    TIMING.flatMap((k) => [
      [k, { type: "bool", description: QUESTIONS[k] }],
      [`${k}_detail`, "If yes, one plain sentence saying what happened. Otherwise leave empty."],
      ...(WARMTH_SIGNALS[k].dated
        ? [[`${k}_date`, "If yes, the date it was announced, as YYYY-MM-DD or YYYY-MM."]]
        : []),
    ]),
  ),
  find_people: true,
  people_focus_prompt:
    "Current leaders of computational chemistry, medicinal chemistry, molecular modeling or drug discovery research. Do not look for email addresses or phone numbers.",
  field_confidence: true,
  wait_seconds: 0,
});

const Job = z.object({
  job_id: z.string().min(1).max(200),
  status: z.enum(["queued", "running", "succeeded", "failed", "canceled"]),
  result: z.record(z.string(), z.unknown()).nullish(),
  next_poll_after: z.number().nullish(),
});
export type Job = z.infer<typeof Job>;

const textOf = (x: unknown, max = 300): string | null =>
  typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null;
const webUrl = (x: unknown): string | null => {
  const s = textOf(x, 2000);
  return s && /^https?:\/\//i.test(s) && URL.canParse(s) ? s : null;
};
const record = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};

/** Outside text is untrusted: only the parts used here are kept. Email and phone are dropped. */
export function parseLead(result: Record<string, unknown>, now: number): Lead {
  const notes = textOf(result.enrichment_notes);
  if (notes?.startsWith("Declined:"))
    throw new PermanentFetchError("declined", "Sixtyfour declined to research this organization.");
  const proof = record(result.enrichment_field_confidence);
  const confidence = (k: string) => {
    const c = record(proof[k]).confidence;
    return typeof c === "number" && c >= 0 && c <= 100 ? c : null;
  };
  const signals: Signal[] = TIMING.map((key) => {
    const value = result[key];
    const { dated } = WARMTH_SIGNALS[key];
    const date = dated ? textOf(result[`${key}_date`], 10) : null;
    // The weakest link decides: a certain event with a guessed date isn't certainly recent.
    const parts = [confidence(key), ...(dated ? [confidence(`${key}_date`)] : [])];
    const sure = parts.every((c) => c !== null) ? Math.min(...(parts as number[])) : null;
    const sources = [
      ...new Set(
        [key, `${key}_detail`, `${key}_date`].flatMap((k) => {
          const list = record(proof[k]).sources;
          return Array.isArray(list) ? list.flatMap((u) => webUrl(u) ?? []) : [];
        }),
      ),
    ].slice(0, 3);
    const proven =
      sure !== null &&
      sure >= MIN_CONFIDENCE &&
      sources.length > 0 &&
      (!dated || isRecent(date, now));
    return {
      key,
      status:
        value === true
          ? proven
            ? "found"
            : "unverified"
          : value === false
            ? "not_found"
            : "unknown",
      detail: value === true ? textOf(result[`${key}_detail`]) : null,
      date,
      confidence: sure,
      sources,
    };
  });
  const leads = Array.isArray(result.leads) ? result.leads.map(record) : null;
  const people = (leads ?? [])
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .flatMap((l): Person[] => {
      const name = textOf(l.name, 120);
      const title = textOf(l.title, 160);
      return name && title
        ? [{ name, title, profile: webUrl(l.linkedin), location: textOf(l.location, 120) }]
        : [];
    })
    .slice(0, MAX_PEOPLE);
  const linked = people.find((p) => p.profile);
  signals.push({
    key: "people",
    status: !leads ? "unknown" : linked ? "found" : people.length ? "unverified" : "not_found",
    detail: people[0] ? `${people[0].name}, ${people[0].title}` : null,
    date: null,
    confidence: null,
    sources: linked?.profile ? [linked.profile] : [],
  });
  return { score: warmthScore(signals), signals, people };
}

async function call(
  path: string,
  key: string,
  post?: { body: string; idempotencyKey: string },
): Promise<Job> {
  const bytes = await fetchBounded(
    `https://${HOST}${path}`,
    // No redirects, so the key can only ever reach this host.
    { allowedHosts: [HOST], maxBytes: 1_000_000, timeoutMs: 30_000, maxRedirects: 0 },
    fetch,
    {
      okStatuses: [200, 202],
      headers: {
        "x-api-key": key,
        ...(post ? { "idempotency-key": post.idempotencyKey } : {}),
      },
      ...(post ? { method: "POST" as const, body: post.body } : {}),
    },
  );
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    json = null;
  }
  const job = Job.safeParse(json);
  if (!job.success)
    throw new PermanentFetchError("bad_response", "Sixtyfour sent a reply we could not read.");
  return job.data;
}

/** Starts one paid job. Repeating it with the same idempotency key doesn't charge again. */
export const startJob = (company: Company, key: string, idempotencyKey: string) =>
  call("/v1/companies/intelligence", key, {
    body: JSON.stringify(requestBody(company)),
    idempotencyKey,
  });
export const getJob = (jobId: string, key: string) =>
  call(`/v1/jobs/${encodeURIComponent(jobId)}`, key);

export function explainFailure(e: unknown): string {
  if (e instanceof PermanentFetchError)
    return (
      {
        http_401: "Sixtyfour did not accept the API key. Check SIXTYFOUR_API_KEY.",
        http_402: "The Sixtyfour account is out of credits.",
        http_422: "Sixtyfour could not use this organization's details.",
        declined: e.message,
        bad_response: e.message,
      }[e.code] ?? "Sixtyfour refused the request."
    );
  return "Sixtyfour could not be reached. Try again later. This check may have used credits.";
}

/**
 * Stands in for the service when no key is set. Same shape as a real reply, so it goes through the
 * same parser. The answers are made up from the organization's name and say so: no real event,
 * person or page is named.
 */
export function sampleResult(name: string, now: number): Record<string, unknown> {
  let seed = 2166136261;
  for (const c of name) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const roll = (salt: number) => (Math.imul(seed ^ (salt * 2654435761), 2246822519) >>> 8) % 100;
  const date = (salt: number) =>
    new Date(now - (20 + (roll(salt) % 100) * 3) * 86_400_000).toISOString().slice(0, 10);
  const proof = (k: string, confidence: number) => ({
    confidence,
    justification: "Sample",
    sources: [`https://example.com/sample/${k}`],
  });
  const text: Record<TimingKey, string> = {
    hiring: "Sample: an open computational chemistry role",
    funding: "Sample: a new financing round",
    leadership: "Sample: a new head of discovery",
    investment: "Sample: an announced AI drug discovery project",
  };
  const result: Record<string, unknown> = {};
  const confidence: Record<string, unknown> = {};
  TIMING.forEach((k, i) => {
    const r = roll(i + 1);
    const value = r < 50 ? true : r < 85 ? false : null;
    result[k] = value;
    if (value === null) return;
    const c = 55 + (roll(i + 11) % 45);
    confidence[k] = proof(k, c);
    if (!value) return;
    result[`${k}_detail`] = text[k];
    if (!WARMTH_SIGNALS[k].dated) return;
    result[`${k}_date`] = date(i + 21);
    confidence[`${k}_date`] = proof(k, c);
  });
  result.leads =
    roll(31) < 75
      ? [
          {
            name: "Sample contact",
            title: "Head of Computational Chemistry",
            linkedin: "https://example.com/sample/contact",
            location: null,
            score: 7,
          },
        ]
      : [];
  result.enrichment_field_confidence = confidence;
  return result;
}
