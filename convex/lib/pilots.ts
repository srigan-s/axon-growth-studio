import { isAsked, type Miss } from "../../domain/pilot";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { audit } from "./auth";
import { fail } from "./errors";

/** Newest first. The first one is the pilot. */
export const cardsOf = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("scorecards")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .order("desc");

/** The one way a mark is written, whether we type it in or the customer does. */
export async function markQuestion(
  ctx: MutationCtx,
  card: Doc<"scorecards">,
  { question, right, why }: { question: number; right: boolean; why: Miss | null },
  actor: string,
) {
  if ((await cardsOf(ctx, card.organizationId).first())?._id !== card._id)
    fail("CONFLICT", "A newer scorecard has replaced this one.");
  const asked = card.questions[question];
  if (!asked || !isAsked(asked, card.tries))
    fail("CONFLICT", "That question isn't being asked in this try.");
  const marks = [...asked.marks.slice(0, card.tries - 1), { right, why: right ? null : why }];
  await ctx.db.patch(card._id, {
    questions: card.questions.map((q, i) => (i === question ? { ...q, marks } : q)),
    changedAt: Date.now(),
  });
  await audit(
    ctx,
    card.workspaceId,
    actor,
    "pilot.marked",
    card.organizationId,
    `Question ${question + 1}, try ${card.tries}: ${right ? "right" : `wrong${why ? `, ${why}` : ""}`}`,
  );
}
