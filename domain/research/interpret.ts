import type { ProviderBlock } from "./response";
import { parseJsonAnswer } from "./response";
import type { ResearchResult } from "./types";
import { validateResearchOutput } from "./validate";

export type Interpretation =
  | { status: "completed" | "inconclusive"; result: ResearchResult; note: string | null }
  | { status: "failed"; error: string };

/**
 * Turns a provider outcome into a persistable decision. Refusals, truncation and unparseable or
 * invalid output fail the run (usage is still charged by the caller); a valid answer with no accepted
 * findings is "inconclusive": honest, not padded.
 */
export function interpretOutcome(
  o: { blocks: readonly ProviderBlock[]; seenUrls: readonly string[]; stopReason: string },
  retrievedAt: string,
): Interpretation {
  if (o.stopReason === "refusal") return { status: "failed", error: "model_refused" };
  if (o.stopReason === "max_tokens") return { status: "failed", error: "output_truncated" };
  if (o.stopReason === "pause_turn")
    return { status: "failed", error: "run_did_not_finish_within_bounds" };
  const raw = parseJsonAnswer(o.blocks);
  if (raw === null) return { status: "failed", error: "output_not_parseable_json" };
  const checked = validateResearchOutput(raw, { seenUrls: new Set(o.seenUrls), retrievedAt });
  if (!checked.ok) return { status: "failed", error: `output_invalid:${checked.reason}` };
  const result = checked.value;
  const hasFacts = result.findings.some((f) => f.kind === "fact");
  if (
    result.findings.length === 0 ||
    (!hasFacts && result.findings.every((f) => f.kind !== "inference"))
  ) {
    return { status: "inconclusive", result, note: "No source-backed findings were accepted." };
  }
  return { status: "completed", result, note: null };
}
