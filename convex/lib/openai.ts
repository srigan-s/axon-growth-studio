import { z } from "zod";
import type { Ask } from "../../domain/ai";
import { callReserveMicros, emptyUsage, RESEARCH_MODEL, type Usage } from "../../domain/budget";
import { fetchBounded } from "../../domain/sources/fetchBounded";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";

const tokens = z.number().int().nonnegative();
const Reply = z.object({
  status: z.string(),
  output: z.array(
    z.object({
      content: z.array(z.object({ type: z.string(), text: z.string().nullish() })).nullish(),
    }),
  ),
  usage: z.object({
    input_tokens: tokens,
    output_tokens: tokens,
    input_tokens_details: z
      .object({ cached_tokens: tokens.nullish(), cache_write_tokens: tokens.nullish() })
      .nullish(),
  }),
});

/**
 * One paid call for a research agent. The worst case is held against the budget first, then replaced by
 * the reported cost. It is never retried, because a lost reply may still have been billed. It does not
 * throw either: without an answer the agent goes on with its rules, and the run says so.
 */
export async function askModel(
  ctx: ActionCtx,
  agentRunId: Id<"agentRuns">,
  ask: Ask,
): Promise<{ text: string; warning: null } | { text: null; warning: string }> {
  const none = (why: string) => ({ text: null, warning: `${why}, so rules were used instead` });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return none("No OpenAI key is set");
  const body = JSON.stringify({
    model: RESEARCH_MODEL,
    reasoning: { effort: "low" },
    max_output_tokens: ask.maxOutputTokens,
    input: [
      { role: "system", content: ask.system },
      { role: "user", content: ask.prompt },
    ],
    text: { format: { type: "json_schema", name: ask.name, strict: true, schema: ask.schema } },
    // OpenAI keeps no copy that can be read back. Its abuse logs are separate.
    store: false,
  });
  const usageId = await ctx.runMutation(internal.budget.reserve, {
    agentRunId,
    micros: callReserveMicros(body.length, ask.maxOutputTokens),
  });
  if (!usageId) return none("The AI budget could not cover this call");
  const settle = (usage: Usage | null) =>
    ctx.runMutation(internal.budget.settle, { usageId, usage });
  try {
    const bytes = await fetchBounded(
      "https://api.openai.com/v1/responses",
      {
        allowedHosts: ["api.openai.com"],
        maxBytes: 2_000_000,
        timeoutMs: 90_000,
        maxRedirects: 0,
      },
      fetch,
      { method: "POST", headers: { authorization: `Bearer ${key}` }, body },
    );
    const { status, output, usage } = Reply.parse(JSON.parse(new TextDecoder().decode(bytes)));
    const read = usage.input_tokens_details?.cached_tokens ?? 0;
    const written = usage.input_tokens_details?.cache_write_tokens ?? 0;
    await settle({
      inputTokens: Math.max(0, usage.input_tokens - read - written),
      outputTokens: usage.output_tokens,
      cacheReadTokens: read,
      cacheWriteTokens: written,
    });
    const text = output
      .flatMap((o) => o.content ?? [])
      .flatMap((c) => (c.type === "output_text" && c.text ? c.text : []))
      .join("");
    return status === "completed" && text
      ? { text, warning: null }
      : none("The AI did not finish its answer");
  } catch (e) {
    const status = Number(/^Upstream status (\d+)/.exec(e instanceof Error ? e.message : "")?.[1]);
    // A refused request was not billed. A timeout or server error may have been.
    await settle(status >= 400 && status < 500 && status !== 408 ? emptyUsage() : null);
    return none(status ? `The AI request failed (${status})` : "The AI gave no usable reply");
  }
}
