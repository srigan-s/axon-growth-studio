"use node";
import Anthropic from "@anthropic-ai/sdk";
import { emptyUsage, type Usage } from "../../domain/budget";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";

export const textOf = (m: Anthropic.Message) =>
  m.content.flatMap((b) => (b.type === "text" ? b.text : [])).join("");

/**
 * One paid call against a hold on the budget, which is then replaced by the reported cost. It is never
 * retried, because a lost reply may still have been billed.
 */
export async function paidCall(
  ctx: ActionCtx,
  usageId: Id<"aiUsageEvents">,
  ask: Anthropic.MessageCreateParamsNonStreaming,
): Promise<Anthropic.Message> {
  const settle = (usage: Usage | null) =>
    ctx.runMutation(internal.budget.settle, { usageId, usage });
  try {
    const client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      maxRetries: 0,
      timeout: 90_000,
    });
    const reply = await client.messages.create(ask);
    await settle({
      inputTokens: reply.usage.input_tokens,
      outputTokens: reply.usage.output_tokens,
      cacheReadTokens: reply.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: reply.usage.cache_creation_input_tokens ?? 0,
    });
    return reply;
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    // A refused request was not billed. A timeout or server error may have been.
    const refused = typeof status === "number" && status >= 400 && status < 500 && status !== 408;
    await settle(refused ? emptyUsage() : null);
    throw e;
  }
}
