import { describe, expect, it, vi } from "vitest";
import {
  fetchBounded,
  PermanentFetchError,
  TransientFetchError,
} from "../domain/sources/fetchBounded";

const limits = {
  allowedHosts: ["data.example.org"],
  maxBytes: 1000,
  timeoutMs: 50,
  maxRedirects: 2,
};
const URL_OK = "https://data.example.org/file.csv";

const respond = (body: string | Uint8Array, init: ResponseInit = { status: 200 }) =>
  new Response(body as BodyInit, init);
const fakeFetch = (handler: (url: string) => Response | Promise<Response>) =>
  vi.fn(async (input: unknown) => handler(String(input))) as unknown as typeof fetch;

describe("fetchBounded", () => {
  it("downloads an allowed HTTPS URL", async () => {
    const bytes = await fetchBounded(
      URL_OK,
      limits,
      fakeFetch(() => respond("a,b\n1,2\n")),
    );
    expect(new TextDecoder().decode(bytes)).toBe("a,b\n1,2\n");
  });

  const refused: [string, string, string][] = [
    ["plain http", "http://data.example.org/f.csv", "scheme_not_allowed"],
    ["other host", "https://evil.example.org/f.csv", "host_not_allowed"],
    ["lookalike host", "https://data.example.org.evil.example.org/f.csv", "host_not_allowed"],
    [
      "credentials in URL",
      ["https://user:pw", "data.example.org/f.csv"].join("@"),
      "credentials_in_url",
    ],
    ["custom port", "https://data.example.org:8443/f.csv", "port_not_allowed"],
    ["not a URL", "not a url", "bad_url"],
  ];
  for (const [label, url, code] of refused) {
    it(`refuses ${label} without making a request`, async () => {
      const f = fakeFetch(() => respond("x"));
      await expect(fetchBounded(url, limits, f)).rejects.toMatchObject({ code });
      expect(f).not.toHaveBeenCalled();
    });
  }

  it("follows redirects only to approved hosts, up to the limit", async () => {
    const f = fakeFetch((url) =>
      url.endsWith("/a")
        ? respond("", { status: 302, headers: { location: "/b" } })
        : respond("done"),
    );
    expect(
      new TextDecoder().decode(await fetchBounded("https://data.example.org/a", limits, f)),
    ).toBe("done");

    const toEvil = fakeFetch(() =>
      respond("", { status: 302, headers: { location: "https://evil.example.org/x" } }),
    );
    await expect(fetchBounded(URL_OK, limits, toEvil)).rejects.toMatchObject({
      code: "host_not_allowed",
    });

    const loop = fakeFetch(() => respond("", { status: 302, headers: { location: "/again" } }));
    await expect(fetchBounded(URL_OK, limits, loop)).rejects.toMatchObject({
      code: "too_many_redirects",
    });
  });

  it("rejects oversized bodies, declared or streamed", async () => {
    const declared = fakeFetch(() =>
      respond("x", { status: 200, headers: { "content-length": "999999" } }),
    );
    await expect(fetchBounded(URL_OK, limits, declared)).rejects.toMatchObject({
      code: "too_large",
    });
    const streamed = fakeFetch(() => respond("x".repeat(5000)));
    await expect(fetchBounded(URL_OK, limits, streamed)).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("classifies transient (429, 5xx, network, timeout) and permanent (404) failures", async () => {
    for (const status of [429, 500, 503]) {
      await expect(
        fetchBounded(
          URL_OK,
          limits,
          fakeFetch(() => respond("", { status })),
        ),
      ).rejects.toBeInstanceOf(TransientFetchError);
    }
    const network = fakeFetch(() => {
      throw new TypeError("network down");
    });
    await expect(fetchBounded(URL_OK, limits, network)).rejects.toBeInstanceOf(TransientFetchError);

    const slow = vi.fn(
      (_: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    ) as unknown as typeof fetch;
    await expect(fetchBounded(URL_OK, limits, slow)).rejects.toBeInstanceOf(TransientFetchError);

    await expect(
      fetchBounded(
        URL_OK,
        limits,
        fakeFetch(() => respond("", { status: 404 })),
      ),
    ).rejects.toBeInstanceOf(PermanentFetchError);
  });
});
