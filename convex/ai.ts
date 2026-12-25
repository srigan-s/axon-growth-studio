"use node";
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { EXTRACTION_SYSTEM, extractionPrompt, parseAiClaims } from "../domain/ai";
import { AI_MODEL, EXTRACTION_MAX_OUTPUT_TOKENS, emptyUsage } from "../domain/budget";
import { toDoc } from "../domain/profile";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { extractedClaim, rawSource } from "./lib/validators";

/** One bounded, paid call. Never retried automatically, because a lost reply may still have been billed. */
export const extract = internalAction({
  args: { agentRunId: v.id("agentRuns"), sources: v.array(rawSource) },
  returns: v.object({
    claims: v.array(extractedClaim),
    rejected: v.number(),
    warning: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, { agentRunId, sources }) => {
    const none = (warning: string) => ({ claims: [], rejected: 0, warning });
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return none("No model key is set, so only rules were used");
    const docs = sources.map(toDoc);
    const usageId = await ctx.runMutation(internal.budget.reserve, { agentRunId });
    if (!usageId) return none("The AI budget could not cover this call, so only rules were used");
    try {
      const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 90_000 });
      const reply = await client.messages.create({
        model: AI_MODEL,
        max_tokens: EXTRACTION_MAX_OUTPUT_TOKENS,
        system: EXTRACTION_SYSTEM,
        output_config: { effort: "low" },
        messages: [{ role: "user", content: extractionPrompt(docs) }],
      });
      await ctx.runMutation(internal.budget.settle, {
        usageId,
        usage: {
          inputTokens: reply.usage.input_tokens,
          outputTokens: reply.usage.output_tokens,
          cacheReadTokens: reply.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: reply.usage.cache_creation_input_tokens ?? 0,
        },
      });
      const text = reply.content.flatMap((b) => (b.type === "text" ? b.text : [])).join("");
      return { ...parseAiClaims(text, docs), warning: null };
    } catch (e) {
      const status = e instanceof Anthropic.APIError ? e.status : undefined;
      // A refused request was not billed. A timeout or server error may have been.
      const refused = typeof status === "number" && status >= 400 && status < 500 && status !== 408;
      await ctx.runMutation(internal.budget.settle, {
        usageId,
        usage: refused ? emptyUsage() : null,
      });
      return none(
        status
          ? `The model request failed (${status}), so only rules were used`
          : "The model reply could not be used, so only rules were used",
      );
    }
  },
});
