import { v } from "convex/values";
import { MAX_ANSWERS, OPEN_DAYS, readAnswer } from "../domain/feedback";
import { readScorecard } from "../domain/pilot";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, type QueryCtx, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { cardsOf, markQuestion } from "./lib/pilots";
import { answerFields, miss } from "./lib/validators";

const editors = ["admin", "analyst"] as const;
const orgArgs = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };
const pageArgs = { token: v.string(), card: v.id("scorecards"), tries: v.number() };
/** Who the audit log names for anything done on the private page. */
const CUSTOMER = "customer:link";
const DAY_MS = 86_400_000;
const SHOWN = 100;

/** Only the newest link can be open. */
const newestLink = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("feedbackLinks")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .order("desc")
    .first();

export const forOrg = query({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const link = await newestLink(ctx, organizationId);
    const answers = await ctx.db
      .query("feedback")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .take(SHOWN);
    return {
      link: link?.open ? { id: link._id, token: link.token, closesAt: link.closesAt } : null,
      answers: answers.map(({ who: _w, linkId: _l, ...answer }) => answer),
    };
  },
});

/** An action, because only actions have real randomness and the token is all that protects the page. */
export const open = action({
  args: orgArgs,
  handler: async (ctx, args): Promise<null> => {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const token = btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_");
    return ctx.runMutation(internal.feedback.create, { ...args, token });
  },
});

export const create = internalMutation({
  args: { ...orgArgs, token: v.string() },
  handler: async (ctx, { workspaceId, organizationId, token }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (!(await cardsOf(ctx, organizationId).first())?.tries)
      fail("CONFLICT", "Start the first try, then ask for their feedback.");
    if ((await newestLink(ctx, organizationId))?.open)
      fail("CONFLICT", "They already have an open page.");
    const now = Date.now();
    const id = await ctx.db.insert("feedbackLinks", {
      workspaceId,
      organizationId,
      token,
      open: true,
      closesAt: now + OPEN_DAYS * DAY_MS,
      actor: identity.tokenIdentifier,
      at: now,
    });
    await ctx.scheduler.runAfter(OPEN_DAYS * DAY_MS, internal.feedback.expire, { id });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "feedback.opened", organizationId);
    return null;
  },
});

export const expire = internalMutation({
  args: { id: v.id("feedbackLinks") },
  handler: async (ctx, { id }) => {
    if (await ctx.db.get(id)) await ctx.db.patch(id, { open: false });
  },
});

export const turnOff = mutation({
  args: { workspaceId: v.id("workspaces"), id: v.id("feedbackLinks") },
  handler: async (ctx, { workspaceId, id }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const link = assertOwned(await ctx.db.get(id), workspaceId);
    await ctx.db.patch(id, { open: false });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "feedback.closed", link.organizationId);
  },
});

const openLink = async (ctx: QueryCtx, token: string) => {
  const link = await ctx.db
    .query("feedbackLinks")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
  return link?.open ? link : null;
};

/** What the token opens, and nothing else: the company's name and the answers it is being asked to mark. */
export const read = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const link = await openLink(ctx, token);
    if (!link) return null;
    const org = await ctx.db.get(link.organizationId);
    const card = await cardsOf(ctx, link.organizationId).first();
    if (!org || !card?.tries) return null;
    const { _id, tries, target, questions } = card;
    return { company: org.name, card: _id, tries, target, questions };
  },
});

async function theirPilot(
  ctx: QueryCtx,
  { token, card: id, tries }: { token: string; card: Id<"scorecards">; tries: number },
) {
  const link = await openLink(ctx, token);
  if (!link || link.closesAt <= Date.now()) fail("NOT_FOUND", "This page has closed.");
  const card = await cardsOf(ctx, link.organizationId).first();
  if (card?._id !== id || card.tries !== tries)
    fail("CONFLICT", "The questions have changed since you opened this page. Please look again.");
  return { link, card };
}

export const mark = mutation({
  args: { ...pageArgs, question: v.number(), right: v.boolean(), why: miss },
  handler: async (ctx, { question, right, why, ...page }) => {
    const { card } = await theirPilot(ctx, page);
    await markQuestion(ctx, card, { question, right, why }, CUSTOMER);
  },
});

export const send = mutation({
  args: { ...pageArgs, who: v.string(), ...answerFields },
  handler: async (ctx, { token, card: id, tries, who, ...raw }) => {
    const { link, card } = await theirPilot(ctx, { token, card: id, tries });
    if (!readScorecard(card).done) fail("CONFLICT", "Mark every answer first.");
    const { answer, problem } = readAnswer(raw);
    if (problem) fail("INVALID_INPUT", problem);
    if (!/^[\w-]{8,64}$/.test(who)) fail("INVALID_INPUT", "Reload the page and send it again.");
    const sent = await ctx.db
      .query("feedback")
      .withIndex("by_link", (q) => q.eq("linkId", link._id))
      .take(MAX_ANSWERS);
    const mine = sent.find((r) => r.who === who && r.scorecardId === id && r.tries === tries);
    if (!mine && sent.length >= MAX_ANSWERS)
      fail("CONFLICT", "This page has taken all the answers it can.");
    const row = { ...answer, at: Date.now() };
    if (mine) await ctx.db.patch(mine._id, row);
    else
      await ctx.db.insert("feedback", {
        workspaceId: link.workspaceId,
        organizationId: link.organizationId,
        linkId: link._id,
        scorecardId: id,
        tries,
        who,
        ...row,
      });
    await audit(
      ctx,
      link.workspaceId,
      CUSTOMER,
      "feedback.sent",
      link.organizationId,
      `Try ${tries}: ${answer.use}`,
    );
  },
});
