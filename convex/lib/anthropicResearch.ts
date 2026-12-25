import Anthropic from "@anthropic-ai/sdk";
import {
  AI_MODEL,
  costMicros,
  emptyUsage,
  MAX_FETCH_CONTENT_TOKENS,
  MAX_FETCHES_PER_RUN,
  MAX_SEARCHES_PER_RUN,
  RESEARCH_MAX_OUTPUT_TOKENS,
  RESEARCH_RESERVE_MICROS,
  type Usage,
} from "../../domain/research/budget";
import { type ResearchSubject, SYSTEM_PROMPT, userPrompt } from "../../domain/research/prompt";
import {
  addUsage,
  type FetchedPage,
  fetchedPages,
  type ProviderBlock,
  type ProviderResponse,
  toolErrorCodes,
  urlsFromToolResults,
  usageOf,
} from "../../domain/research/response";

export type ProviderOutcome = {
  blocks: ProviderBlock[];
  seenUrls: string[];
  pages: Map<string, FetchedPage>;
  usage: Usage;
  stopReason: string;
  toolErrors: string[];
  /** True when a request was sent whose billing outcome is unknown (timeout/connection loss). */
  billingUncertain: boolean;
};

export type ResearchProvider = (subject: ResearchSubject) => Promise<ProviderOutcome>;

const MAX_REQUESTS = 4; // one initial call plus at most three pause_turn continuations
const TIMEOUT_MS = 150_000;

/**
 * Live provider. Basic (non-dynamic-filtering) web tools keep cost predictable: results enter context
 * directly, searches cost $10/1000, fetch has no per-use fee. max_uses spans pause_turn continuations.
 * No SDK retries: the workflow journal and the budget ledger own retry policy, and a silent retry
 * would spend unbudgeted money.
 */
export function anthropicProvider(apiKey: string): ResearchProvider {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: TIMEOUT_MS });
  return async (subject) => {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt(subject) }];
    let usage = emptyUsage();
    let blocks: ProviderBlock[] = [];
    const allBlocks: ProviderBlock[] = [];
    let stopReason = "unknown";
    for (let i = 0; i < MAX_REQUESTS; i++) {
      let response: Anthropic.Message;
      try {
        response = await client.messages.create({
          model: AI_MODEL,
          max_tokens: RESEARCH_MAX_OUTPUT_TOKENS,
          system: SYSTEM_PROMPT,
          output_config: { effort: "medium" },
          tools: [
            { type: "web_search_20250305", name: "web_search", max_uses: MAX_SEARCHES_PER_RUN },
            {
              type: "web_fetch_20250910",
              name: "web_fetch",
              max_uses: MAX_FETCHES_PER_RUN,
              max_content_tokens: MAX_FETCH_CONTENT_TOKENS,
            },
          ],
          messages,
        });
      } catch (error) {
        const definitive =
          error instanceof Anthropic.APIError &&
          typeof error.status === "number" &&
          error.status < 500 &&
          error.status !== 408;
        const err = new Error(
          `provider_error:${error instanceof Anthropic.APIError ? (error.status ?? "connection") : "unknown"}`,
        ) as Error & { usage: Usage; billingUncertain: boolean };
        err.usage = usage;
        err.billingUncertain = !definitive;
        throw err;
      }
      const r = response as unknown as ProviderResponse;
      usage = addUsage(usage, usageOf(r));
      blocks = r.content;
      allBlocks.push(...r.content);
      stopReason = r.stop_reason ?? "unknown";
      if (stopReason !== "pause_turn") break;
      // Stop continuing when spend approaches the reservation; never exceed what was reserved.
      if (costMicros(usage) > RESEARCH_RESERVE_MICROS * 0.7) break;
      messages.push({ role: "assistant", content: response.content });
    }
    return {
      blocks,
      seenUrls: urlsFromToolResults(allBlocks),
      pages: fetchedPages(allBlocks),
      usage,
      stopReason,
      toolErrors: toolErrorCodes(allBlocks),
      billingUncertain: false,
    };
  };
}
