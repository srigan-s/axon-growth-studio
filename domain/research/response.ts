import { emptyUsage, type Usage } from "./budget";

/** Structural view of the provider response: only the fields we read, so mocks and the SDK both fit. */
export type ProviderBlock = {
  type: string;
  text?: string;
  content?: unknown;
  input?: unknown;
};
export type ProviderResponse = {
  content: ProviderBlock[];
  stop_reason: string | null;
  usage: {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
    server_tool_use?: {
      web_search_requests?: number | null;
      web_fetch_requests?: number | null;
    } | null;
  };
};

export function usageOf(r: ProviderResponse): Usage {
  const u = r.usage;
  return {
    inputTokens: u.input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    searches: u.server_tool_use?.web_search_requests ?? 0,
    fetches: u.server_tool_use?.web_fetch_requests ?? 0,
  };
}

export function addUsage(a: Usage, b: Usage): Usage {
  const o = emptyUsage();
  for (const k of Object.keys(o) as (keyof Usage)[]) o[k] = a[k] + b[k];
  return o;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * URLs the tools actually returned (search results and fetched pages). Anything not in this set can
 * never become a source: it is the provenance anchor for validation.
 */
export function urlsFromToolResults(blocks: readonly ProviderBlock[]): string[] {
  const urls = new Set<string>();
  for (const b of blocks) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) if (isRecord(r) && typeof r.url === "string") urls.add(r.url);
    }
    if (
      b.type === "web_fetch_tool_result" &&
      isRecord(b.content) &&
      typeof b.content.url === "string"
    ) {
      urls.add(b.content.url);
    }
  }
  return [...urls];
}

/** Tool errors arrive as HTTP 200 with an error object; surface their codes for the run record. */
export function toolErrorCodes(blocks: readonly ProviderBlock[]): string[] {
  const codes: string[] = [];
  for (const b of blocks) {
    if (
      (b.type === "web_search_tool_result" || b.type === "web_fetch_tool_result") &&
      isRecord(b.content)
    ) {
      const code = b.content.error_code;
      if (typeof code === "string") codes.push(code);
    }
  }
  return codes;
}

/** The final JSON answer: last text block, tolerant of a stray code fence. Returns null if unparseable. */
export function parseJsonAnswer(blocks: readonly ProviderBlock[]): unknown | null {
  const text = blocks
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .join("\n")
    .trim();
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(unfenced.slice(start, end + 1));
  } catch {
    return null;
  }
}

export type FetchedPage = { text: string | null; format: "text" | "pdf_or_binary" };

/** Page text the web_fetch tool actually returned, by URL. Used to verify excerpts at run time. */
export function fetchedPages(blocks: readonly ProviderBlock[]): Map<string, FetchedPage> {
  const pages = new Map<string, FetchedPage>();
  for (const b of blocks) {
    if (
      b.type !== "web_fetch_tool_result" ||
      !isRecord(b.content) ||
      typeof b.content.url !== "string"
    )
      continue;
    const doc = isRecord(b.content.content) ? b.content.content : null;
    const source = doc && isRecord(doc.source) ? doc.source : null;
    if (source?.type === "text" && typeof source.data === "string") {
      pages.set(b.content.url, { text: source.data, format: "text" });
    } else if (source) {
      pages.set(b.content.url, { text: null, format: "pdf_or_binary" });
    }
  }
  return pages;
}
