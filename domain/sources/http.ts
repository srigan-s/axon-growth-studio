import { type FetchLimits, fetchBounded, TransientFetchError } from "./fetchBounded";

export type HttpClient = {
  json: (url: string, body?: unknown) => Promise<unknown>;
  text: (url: string, allowedHosts: readonly string[]) => Promise<string>;
  /** A site's own list of its pages. These files are large, so they get a registry's patience. */
  list: (url: string, allowedHosts: readonly string[]) => Promise<string>;
  stats: { calls: number; retries: number };
};

/** Registry hosts. Organization websites are passed per call, and only for that organization's own domain. */
const API_HOSTS = [
  "api.openalex.org",
  "www.ebi.ac.uk",
  "api.reporter.nih.gov",
  "clinicaltrials.gov",
] as const;
/** Job board services that publish open jobs for anyone to read. */
const JOB_HOSTS = [
  "boards-api.greenhouse.io",
  "api.ashbyhq.com",
  "api.lever.co",
  "apply.workable.com",
] as const;
const WORKDAY_HOST = /^[a-z0-9-]+\.wd\d{1,3}\.myworkdayjobs\.com$/;

/** Pauses between two requests to the same host. The job sites are set to the delay their robots.txt asks for. */
const MIN_INTERVAL_MS: Record<string, number> = {
  "api.reporter.nih.gov": 1000,
  "api.openalex.org": 120,
  "clinicaltrials.gov": 200,
  "www.ebi.ac.uk": 150,
  "api.lever.co": 1000,
  "www.novartis.com": 2000,
  "www.wuxiappteccareers.com": 2000,
  "myworkdayjobs.com": 4000,
};
/** Every Workday customer has its own host name, but they all share one limit. */
const pacedAs = (host: string) => (WORKDAY_HOST.test(host) ? "myworkdayjobs.com" : host);
/** `maxPauseMs` is the longest a busy server can ask us to wait. Past that, as when a daily limit is used up, it fails at once. */
const REGISTRY = { attempts: 3, timeoutMs: 20_000, maxPauseMs: 30_000 };
/** Company websites are optional evidence, so a slow one gets less patience than a registry. */
const WEBSITE = { attempts: 2, timeoutMs: 8_000, maxPauseMs: 5_000 };

/** Rate-limited client with bounded backoff on transient failures. Permanent failures are not retried. */
export function createHttp(
  options: {
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    timeoutMs?: number;
    now?: () => number;
  } = {},
): HttpClient {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const last = new Map<string, number>();
  const stats = { calls: 0, retries: 0 };

  async function run(
    url: string,
    hosts: readonly string[],
    accept: string,
    { body, website = false }: { body?: unknown; website?: boolean } = {},
  ) {
    const patience = website ? WEBSITE : REGISTRY;
    const limits: FetchLimits = {
      allowedHosts: hosts,
      maxBytes: 6_000_000,
      timeoutMs: options.timeoutMs ?? patience.timeoutMs,
      maxRedirects: 3,
    };
    const host = pacedAs(new URL(url).hostname);
    for (let attempt = 1; ; attempt++) {
      const wait = (last.get(host) ?? 0) + (MIN_INTERVAL_MS[host] ?? 300) - now();
      if (wait > 0) await sleep(wait);
      last.set(host, now());
      stats.calls++;
      try {
        const bytes = await fetchBounded(url, limits, options.fetchImpl ?? fetch, {
          accept,
          ...(body === undefined ? {} : { method: "POST" as const, body: JSON.stringify(body) }),
        });
        return new TextDecoder().decode(bytes);
      } catch (error) {
        if (!(error instanceof TransientFetchError) || attempt >= patience.attempts) throw error;
        const asked = error.retryAfterMs ?? 0;
        if (asked > patience.maxPauseMs) throw error;
        stats.retries++;
        await sleep(Math.max(asked, 500 * 2 ** (attempt - 1)));
      }
    }
  }

  return {
    stats,
    json: async (url, body) => {
      const host = new URL(url).hostname;
      const hosts = WORKDAY_HOST.test(host) ? [host] : [...API_HOSTS, ...JOB_HOSTS];
      return JSON.parse(await run(url, hosts, "application/json", { body }));
    },
    text: (url, hosts) => run(url, hosts, "text/html,text/plain;q=0.8", { website: true }),
    list: (url, hosts) => run(url, hosts, "application/xml,text/xml;q=0.9,*/*;q=0.5"),
  };
}
