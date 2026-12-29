import { v } from "convex/values";
import { MAX_QUESTIONS, questionsProblem, readScorecard, usualTarget } from "../domain/pilot";
import { mutation, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { cardsOf, markQuestion } from "./lib/pilots";
import { miss, num, readyItem, text } from "./lib/validators";

const editors = ["admin", "analyst"] as const;
const orgArgs = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };
/** Older results past this many are kept but not shown. */
const SHOWN = 20;

export const get = query({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const ready = await ctx.db
      .query("readiness")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .collect();
    return { ready, cards: await cardsOf(ctx, organizationId).take(SHOWN) };
  },
});

/** Ticks one thing off by saying who or what it is. Null takes the tick away. */
export const setReady = mutation({
  args: { ...orgArgs, item: readyItem, detail: text },
  handler: async (ctx, { workspaceId, organizationId, item, detail }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const said = detail?.trim() ?? null;
    if (said !== null && (!said || said.length > 200))
      fail("INVALID_INPUT", "Say who or what in up to 200 characters.");
    const old = await ctx.db
      .query("readiness")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId).eq("item", item))
      .unique();
    if (old) await ctx.db.delete(old._id);
    if (said)
      await ctx.db.insert("readiness", {
        workspaceId,
        organizationId,
        item,
        detail: said,
        actor: identity.tokenIdentifier,
        at: Date.now(),
      });
    const action = said ? "pilot.ready" : "pilot.not_ready";
    await audit(ctx, workspaceId, identity.tokenIdentifier, action, organizationId, item);
  },
});

/**
 * Saves the questions, and with `start` locks them and the target. Once the first try has started they can't
 * change, so a new set needs `after`: the scorecard on screen when somebody chose to start again.
 */
export const saveQuestions = mutation({
  args: {
    ...orgArgs,
    questions: v.array(v.string()),
    target: num,
    start: v.boolean(),
    after: v.union(v.id("scorecards"), v.null()),
  },
  handler: async (ctx, { workspaceId, organizationId, target, start, after, ...a }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (a.questions.length > MAX_QUESTIONS)
      fail("INVALID_INPUT", `${MAX_QUESTIONS} questions is the most.`);
    const asks = a.questions.map((q) => q.trim()).filter(Boolean);
    const agreed = start ? (target ?? usualTarget(asks.length)) : null;
    const problem = questionsProblem(asks, agreed);
    if (problem) fail("INVALID_INPUT", problem);
    const newest = await cardsOf(ctx, organizationId).first();
    if (newest?.tries && newest._id !== after)
      fail("CONFLICT", "The questions and the target were locked when the first try started.");
    const now = Date.now();
    const card = {
      questions: asks.map((ask) => ({ ask, marks: [] })),
      target: agreed ?? target,
      tries: start ? 1 : 0,
      agreedAt: start ? now : null,
      changedAt: now,
      actor: identity.tokenIdentifier,
    };
    if (newest && !newest.tries) await ctx.db.patch(newest._id, card);
    else await ctx.db.insert("scorecards", { workspaceId, organizationId, ...card });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      start ? "pilot.started" : "pilot.questions_saved",
      organizationId,
      start ? `${agreed} of ${asks.length}` : undefined,
    );
  },
});

export const mark = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    id: v.id("scorecards"),
    question: v.number(),
    right: v.boolean(),
    why: miss,
  },
  handler: async (ctx, { workspaceId, id, ...marked }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const card = assertOwned(await ctx.db.get(id), workspaceId);
    await markQuestion(ctx, card, marked, identity.tokenIdentifier);
  },
});

/** Asks the missed questions again. The marks so far can't change after this. */
export const askAgain = mutation({
  args: { workspaceId: v.id("workspaces"), id: v.id("scorecards") },
  handler: async (ctx, { workspaceId, id }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const card = assertOwned(await ctx.db.get(id), workspaceId);
    if ((await cardsOf(ctx, card.organizationId).first())?._id !== id)
      fail("CONFLICT", "A newer scorecard has replaced this one.");
    if (!readScorecard(card).canRetry)
      fail("CONFLICT", "These questions can't be asked again now.");
    const tries = card.tries + 1;
    await ctx.db.patch(id, { tries, changedAt: Date.now() });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "pilot.asked_again",
      card.organizationId,
      `Try ${tries}`,
    );
  },
});
