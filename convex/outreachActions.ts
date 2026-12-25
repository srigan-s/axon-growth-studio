"use node";
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { OUTREACH_SYSTEM, outreachUserPrompt } from "../domain/outreach/prompt";
import { validateOutreach } from "../domain/outreach/validate";
import {
  AI_MODEL,
  costMicros,
  OUTREACH_MAX_OUTPUT_TOKENS,
  OUTREACH_RESERVE_MICROS,
} from "../domain/research/budget";
import { type ProviderResponse, parseJsonAnswer, usageOf } from "../domain/research/response";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

/**
 * One bounded model call (no tools, no web). No SDK retries; a single attempt is reserved and billed.
 * Output is validated before it is stored; a rejected draft is charged but never saved.
 */
export const generate = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    actor: v.string(),
  },
  handler: async (ctx, args): Promise<void> => {
    const settle = (spent: number, error: string) =>
      ctx.runMutation(internal.outreach.settleDraft, {
        workspaceId: args.workspaceId,
        organizationId: args.organizationId,
        actor: args.actor,
        costMicros: spent,
        error,
      });
    const input = await ctx.runQuery(internal.outreach.loadDraftInput, {
      organizationId: args.organizationId,
    });
    const key = process.env.ANTHROPIC_API_KEY;
    if (!input || !key || input.facts.length === 0) {
      await settle(0, !key ? "provider_not_configured" : "no_verified_facts");
      return;
    }
    try {
      const client = new Anthropic({ apiKey: key, maxRetries: 0, timeout: 90_000 });
      const response = await client.messages.create({
        model: AI_MODEL,
        max_tokens: OUTREACH_MAX_OUTPUT_TOKENS,
        system: OUTREACH_SYSTEM,
        output_config: { effort: "low" },
        messages: [{ role: "user", content: outreachUserPrompt(input) }],
      });
      const r = response as unknown as ProviderResponse;
      const spent = costMicros(usageOf(r));
      const raw = r.stop_reason === "end_turn" ? parseJsonAnswer(r.content) : null;
      const checked = validateOutreach(raw, input.factText);
      if (!checked.ok) {
        await settle(spent, `draft_rejected:${checked.reason}`);
        return;
      }
      await ctx.runMutation(internal.outreach.settleDraft, {
        workspaceId: args.workspaceId,
        organizationId: args.organizationId,
        actor: args.actor,
        researchRunId: input.researchRunId,
        content: checked.value,
        costMicros: spent,
      });
    } catch (error) {
      const definitive =
        error instanceof Anthropic.APIError &&
        typeof error.status === "number" &&
        error.status < 500 &&
        error.status !== 408;
      await settle(definitive ? 0 : OUTREACH_RESERVE_MICROS, "provider_error");
    }
  },
});
