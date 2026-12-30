/**
 * Bounded, allow-listed HTTPS download. Safe against: unapproved hosts, unsafe redirects, slow or
 * endless bodies and oversized responses. Failures are classified so callers can retry only the
 * transient ones (network, timeout, 429, 5xx); everything else is permanent.
 */
export type FetchLimits = {
  allowedHosts: readonly string[];
  maxBytes: number;
  timeoutMs: number;
  maxRedirects: number;
};

export const USER_AGENT =
  "AxonGrowthStudio/0.1 (independent demo; +https://github.com/srigan-s/axon-growth-studio)";

export class TransientFetchError extends Error {
  readonly transient = true;
  constructor(
    message: string,
    /** How long the server asked us to wait before trying again, when it said. */
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

export class PermanentFetchError extends Error {
  readonly transient = false;
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function checkUrl(raw: string, allowedHosts: readonly string[]): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PermanentFetchError("bad_url", "Source URL is not valid.");
  }
  if (url.protocol !== "https:") throw new PermanentFetchError("scheme_not_allowed", "HTTPS only.");
  if (url.username || url.password)
    throw new PermanentFetchError("credentials_in_url", "No credentials in URLs.");
  if (url.port && url.port !== "443")
    throw new PermanentFetchError("port_not_allowed", "Default port only.");
  if (!allowedHosts.includes(url.hostname)) {
    throw new PermanentFetchError(
      "host_not_allowed",
      "The address leads to a host that is not on the approved list, such as a site that moved to another domain.",
    );
  }
  return url;
}

/** Only a number of seconds is read. A server that sends a date gets our usual pause. */
function retryAfterMs(response: Response): number | null {
  const seconds = Number(response.headers.get("retry-after") || Number.NaN);
  return seconds >= 0 ? seconds * 1000 : null;
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > maxBytes)
    throw new PermanentFetchError("too_large", "Response exceeds the size limit.");
  if (!response.body) throw new TransientFetchError("Empty response body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new PermanentFetchError("too_large", "Response exceeds the size limit.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function fetchBounded(
  startUrl: string,
  limits: FetchLimits,
  fetchImpl: typeof fetch = fetch,
  request: {
    method?: "GET" | "POST";
    body?: string;
    accept?: string;
    /** Sent again after an approved redirect. With a secret here, allow no redirects. */
    headers?: Record<string, string>;
    okStatuses?: readonly number[];
  } = {},
): Promise<Uint8Array> {
  let url = checkUrl(startUrl, limits.allowedHosts);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Some runtimes keep a hung connection open after abort(), so waiting is bounded here as well.
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TransientFetchError("Network error or timeout."));
    }, limits.timeoutMs);
  });
  expired.catch(() => {});
  try {
    for (let hop = 0; hop <= limits.maxRedirects; hop++) {
      let response: Response;
      try {
        response = await Promise.race([
          expired,
          fetchImpl(url.toString(), {
            redirect: "manual",
            signal: controller.signal,
            method: request.method ?? "GET",
            headers: {
              accept: request.accept ?? "application/json",
              "user-agent": USER_AGENT,
              ...(request.body ? { "content-type": "application/json" } : {}),
              ...request.headers,
            },
            ...(request.body ? { body: request.body } : {}),
          }),
        ]);
      } catch {
        throw new TransientFetchError("Network error or timeout.");
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location)
          throw new PermanentFetchError("bad_redirect", "Redirect without a location.");
        url = checkUrl(new URL(location, url).toString(), limits.allowedHosts);
        continue;
      }
      if (response.status === 429 || response.status >= 500) {
        throw new TransientFetchError(
          `Upstream status ${response.status}.`,
          retryAfterMs(response),
        );
      }
      if (!(request.okStatuses ?? [200]).includes(response.status)) {
        throw new PermanentFetchError(
          `http_${response.status}`,
          `Upstream status ${response.status}.`,
        );
      }
      try {
        return await Promise.race([expired, readCapped(response, limits.maxBytes)]);
      } catch (error) {
        if (error instanceof PermanentFetchError) throw error;
        throw new TransientFetchError("Body read failed or timed out.");
      }
    }
    throw new PermanentFetchError("too_many_redirects", "Too many redirects.");
  } finally {
    clearTimeout(timer);
  }
}
