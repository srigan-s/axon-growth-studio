import { v } from "convex/values";
import { asButtons, answer as findAnswer, openers } from "../domain/answers";
import {
  askAgainOn,
  isVisitor,
  LATER,
  MAX_FROM_ONE,
  MAX_QUESTIONS,
  MAX_VISITORS,
  NOTE_LENGTH,
  PAGE_DAYS,
  QUESTION_LENGTH,
  REPLY_LENGTH,
} from "../domain/customerPage";
import { filmMatches } from "../domain/film";
import { DAY_MS, progress } from "../domain/plans";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { CUSTOMER, newToken } from "./lib/links";
import { followAnswer, readPage, shownMatch } from "./lib/pages";
import { orgOpportunities } from "./lib/solutions";
import { advanceStage } from "./lib/stages";
import { pageAnswer, text } from "./lib/validators";

const editors = ["admin", "analyst"] as const;
const orgArgs = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };
const visitorArgs = { token: v.string(), who: v.string() };

/** Only the newest page can be open. */
const newestPage = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("companyPages")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .order("desc")
    .first();

/** What we see: whether they opened it, what they answered and what they asked. */
export const forOrg = query({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const page = await newestPage(ctx, organizationId);
    const visits = await ctx.db
      .query("pageVisits")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .take(200);
    const questions = await ctx.db
      .query("pageQuestions")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .take(200);
    const theirs = page ? visits.filter((p) => p.pageId === page._id) : [];
    return {
      page: page && {
        id: page._id,
        token: page.token,
        /** The match its video is about now, or null when none is left and the link shows nothing. */
        shows: (await shownMatch(ctx, org, page))?.capabilityKey ?? null,
        open: page.open,
        closesAt: page.closesAt,
        people: theirs.length,
        firstAt: theirs.length ? Math.min(...theirs.map((p) => p.firstAt)) : null,
        shared: theirs.filter((p) => p.sharedAt !== null).length,
      },
      answers: visits.flatMap(({ _id, answer, again, note, answeredAt }) =>
        answer && answeredAt ? [{ id: _id, answer, again, note, at: answeredAt }] : [],
      ),
      questions: questions.map(({ _id, text, said, status, reply, at }) => ({
        id: _id,
        text,
        said: said.map((s) => s.text).join(" "),
        status,
        reply,
        at,
      })),
    };
  },
});

/** An action, because only actions have real randomness and the token is all that protects the page. */
export const open = action({
  args: { ...orgArgs, capabilityKey: v.string() },
  handler: async (ctx, args): Promise<null> =>
    ctx.runMutation(internal.pages.create, { ...args, token: newToken() }),
});

export const create = internalMutation({
  args: { ...orgArgs, capabilityKey: v.string(), token: v.string() },
  handler: async (ctx, { workspaceId, organizationId, capabilityKey, token }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const matches = filmMatches(org.disposition, await orgOpportunities(ctx, organizationId));
    if (!matches.some((m) => m.capabilityKey === capabilityKey))
      fail("CONFLICT", "There is no video for them about that yet.");
    if ((await newestPage(ctx, organizationId))?.open)
      fail("CONFLICT", "They already have a page. Close it to make a new one.");
    const now = Date.now();
    const id = await ctx.db.insert("companyPages", {
      workspaceId,
      organizationId,
      token,
      capabilityKey,
      open: true,
      closesAt: now + PAGE_DAYS * DAY_MS,
      actor: identity.tokenIdentifier,
      at: now,
    });
    await ctx.scheduler.runAfter(PAGE_DAYS * DAY_MS, internal.pages.expire, { id });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "page.opened", organizationId);
    return null;
  },
});

export const expire = internalMutation({
  args: { id: v.id("companyPages") },
  handler: async (ctx, { id }) => {
    if (await ctx.db.get(id)) await ctx.db.patch(id, { open: false });
  },
});

export const turnOff = mutation({
  args: { workspaceId: v.id("workspaces"), id: v.id("companyPages") },
  handler: async (ctx, { workspaceId, id }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const page = assertOwned(await ctx.db.get(id), workspaceId);
    await ctx.db.patch(id, { open: false });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "page.closed", page.organizationId);
  },
});

/** A person's answer to a question the helper couldn't settle. It shows up on their page and goes nowhere else. */
export const reply = mutation({
  args: { workspaceId: v.id("workspaces"), id: v.id("pageQuestions"), reply: v.string() },
  handler: async (ctx, { workspaceId, id, reply }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const row = assertOwned(await ctx.db.get(id), workspaceId);
    const clean = reply.trim();
    if (!clean || clean.length > REPLY_LENGTH)
      fail("INVALID_INPUT", `An answer needs 1 to ${REPLY_LENGTH} characters.`);
    await ctx.db.patch(id, { reply: clean, repliedAt: Date.now(), status: "answered" });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "page.replied", row.organizationId);
  },
});

const openPage = async (ctx: QueryCtx, token: string) => {
  const page = await ctx.db
    .query("companyPages")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
  return page?.open ? page : null;
};

/** What the page shows. No account is needed, so it holds only what the company may see. */
export const read = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const page = await openPage(ctx, token);
    const shown = page && (await readPage(ctx, page));
    if (!shown) return null;
    const { film, about, dates } = shown;
    // Which questions come first depends on whether they have begun, not on what day it is.
    const now = { ...about, plan: progress(dates, page.at) };
    return {
      film,
      about,
      dates,
      closesAt: page.closesAt,
      starts: asButtons(openers(now), now),
    };
  },
});

const visitOf = (ctx: QueryCtx, pageId: Id<"companyPages">, who: string) =>
  ctx.db
    .query("pageVisits")
    .withIndex("by_page", (q) => q.eq("pageId", pageId).eq("who", who))
    .unique();

/** One visitor's own answer and conversation. Nobody else's, even at the same company. */
export const thread = query({
  args: visitorArgs,
  handler: async (ctx, { token, who }) => {
    const page = isVisitor(who) ? await openPage(ctx, token) : null;
    if (!page) return null;
    const visit = await visitOf(ctx, page._id, who);
    const questions = await ctx.db
      .query("pageQuestions")
      .withIndex("by_page", (q) => q.eq("pageId", page._id).eq("who", who))
      .take(MAX_FROM_ONE);
    return {
      answer: visit?.answer ?? null,
      again: visit?.again ?? null,
      note: visit?.note ?? null,
      questions: questions.map(({ _id, text, said, next, status, reply }) => ({
        id: _id,
        text,
        said,
        next,
        status,
        reply,
      })),
    };
  },
});

async function visitor(ctx: MutationCtx, token: string, who: string) {
  if (!isVisitor(who)) fail("INVALID_INPUT", "Reload the page and try again.");
  const page = await openPage(ctx, token);
  if (!page || page.closesAt <= Date.now()) fail("NOT_FOUND", "This page has closed.");
  return page;
}

/** Finds the visitor, or adds them. The first one also shows that our message arrived. */
async function arrive(ctx: MutationCtx, page: Doc<"companyPages">, who: string) {
  const found = await visitOf(ctx, page._id, who);
  if (found) return found;
  const others = await ctx.db
    .query("pageVisits")
    .withIndex("by_page", (q) => q.eq("pageId", page._id))
    .take(MAX_VISITORS);
  if (others.length >= MAX_VISITORS) return null;
  const now = Date.now();
  const { workspaceId, organizationId } = page;
  const id = await ctx.db.insert("pageVisits", {
    workspaceId,
    organizationId,
    pageId: page._id,
    who,
    firstAt: now,
    lastAt: now,
    answer: null,
    again: null,
    note: null,
    answeredAt: null,
    sharedAt: null,
  });
  if (!others.length) {
    const org = await ctx.db.get(organizationId);
    if (org) await advanceStage(ctx, org, "contacted", CUSTOMER);
    await audit(ctx, workspaceId, CUSTOMER, "page.visited", organizationId);
  }
  return ctx.db.get(id);
}

const HOUR = 3_600_000;
export const visit = mutation({
  args: visitorArgs,
  handler: async (ctx, { token, who }) => {
    const seen = await arrive(ctx, await visitor(ctx, token, who), who);
    if (seen && Date.now() - seen.lastAt > HOUR)
      await ctx.db.patch(seen._id, { lastAt: Date.now() });
  },
});

export const answer = mutation({
  args: {
    ...visitorArgs,
    answer: pageAnswer,
    /** How many days to wait, when the answer is not now. */
    wait: v.union(v.number(), v.null()),
    note: text,
  },
  handler: async (ctx, { token, who, answer, wait, note }) => {
    const page = await visitor(ctx, token, who);
    const theirs = await arrive(ctx, page, who);
    if (!theirs) fail("CONFLICT", "Too many people have opened this page. Reply to our message.");
    const clean = (answer === "yes" && note?.trim()) || null;
    if (clean && clean.length > NOTE_LENGTH)
      fail("INVALID_INPUT", `Keep it under ${NOTE_LENGTH} characters.`);
    const now = Date.now();
    const days = answer === "later" && LATER.find(([d]) => d === wait)?.[0];
    const again = days ? askAgainOn(now, days) : null;
    await ctx.db.patch(theirs._id, { answer, again, note: clean, answeredAt: now, lastAt: now });
    const org = await ctx.db.get(page.organizationId);
    const all = await ctx.db
      .query("pageVisits")
      .withIndex("by_page", (q) => q.eq("pageId", page._id))
      .take(MAX_VISITORS);
    if (org)
      await followAnswer(
        ctx,
        org,
        all.map((a) => a.answer),
        { again, note: clean },
      );
    await audit(
      ctx,
      page.workspaceId,
      CUSTOMER,
      "page.answered",
      page.organizationId,
      { yes: "Yes", later: "Not now", no: "Don't ask again" }[answer],
    );
  },
});

/** They sent the page to a colleague themselves. It is not an answer. */
export const share = mutation({
  args: visitorArgs,
  handler: async (ctx, { token, who }) => {
    const page = await visitor(ctx, token, who);
    const theirs = await arrive(ctx, page, who);
    if (!theirs || theirs.sharedAt !== null) return;
    await ctx.db.patch(theirs._id, { sharedAt: Date.now() });
    await audit(ctx, page.workspaceId, CUSTOMER, "page.shared", page.organizationId);
  },
});

export const ask = mutation({
  args: { ...visitorArgs, text: v.string(), instead: v.optional(v.id("pageQuestions")) },
  handler: async (ctx, { token, who, text, instead }) => {
    const page = await visitor(ctx, token, who);
    const clean = text.trim();
    if (!clean || clean.length > QUESTION_LENGTH)
      fail("INVALID_INPUT", `Keep a question between 1 and ${QUESTION_LENGTH} characters.`);
    const asked = await ctx.db
      .query("pageQuestions")
      .withIndex("by_page", (q) => q.eq("pageId", page._id))
      .take(MAX_QUESTIONS);
    if (asked.length >= MAX_QUESTIONS || asked.filter((q) => q.who === who).length >= MAX_FROM_ONE)
      fail("CONFLICT", "That's all this page can take. Reply to our message with anything else.");
    const shown = await readPage(ctx, page);
    if (!shown) fail("NOT_FOUND", "This page has closed.");
    // They tapped the question they meant, so the one we couldn't read no longer needs a person.
    const meant = asked.find((q) => q._id === instead && q.who === who);
    if (meant?.status === "waiting")
      await ctx.db.patch(meant._id, { status: "answered", said: [], next: [] });
    const about = { ...shown.about, plan: progress(shown.dates, Date.now()) };
    const said = findAnswer(clean, about);
    await ctx.db.insert("pageQuestions", {
      workspaceId: page.workspaceId,
      organizationId: page.organizationId,
      pageId: page._id,
      who,
      text: clean,
      keys: said.keys,
      said: said.say,
      next: asButtons(said.next, about),
      status: said.pass ? "waiting" : "answered",
      reply: null,
      repliedAt: null,
      at: Date.now(),
    });
    await arrive(ctx, page, who);
  },
});

/** The helper answered something else, so they want a person. */
export const passOn = mutation({
  args: { ...visitorArgs, id: v.id("pageQuestions") },
  handler: async (ctx, { token, who, id }) => {
    const page = await visitor(ctx, token, who);
    const row = await ctx.db.get(id);
    if (!row || row.pageId !== page._id || row.who !== who) fail("NOT_FOUND", "Not found.");
    if (row.reply === null) await ctx.db.patch(id, { status: "waiting" });
  },
});
