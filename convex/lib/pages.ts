import type { About } from "../../domain/answers";
import { type PageAnswer, theirAnswer } from "../../domain/customerPage";
import { demoToSend, why } from "../../domain/examples";
import { filmMatches } from "../../domain/film";
import { STAGES } from "../../domain/stages";
import { estimateValue } from "../../domain/value";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { demoMatches } from "./demos";
import { orgSources } from "./evidence";
import { CUSTOMER } from "./links";
import { planRows, readPlan } from "./plans";
import { orgOpportunities } from "./solutions";
import { moveStage } from "./stages";

/** What the page is about now. Research can be redone after it was sent, and the match it was made about can go. */
export async function shownMatch(
  ctx: QueryCtx,
  org: Doc<"organizations">,
  page: Doc<"companyPages">,
) {
  const matches = filmMatches(org.disposition, await orgOpportunities(ctx, org._id));
  return matches.find((m) => m.capabilityKey === page.capabilityKey) ?? matches[0] ?? null;
}

/**
 * Everything a company sees on its page. It holds their name, their own public words, our example numbers and
 * Mirror's public demo. Scores, notes, contacts and prices stay on our side.
 */
export async function readPage(ctx: QueryCtx, page: Doc<"companyPages">) {
  const org = await ctx.db.get(page.organizationId);
  if (!org) return null;
  const match = await shownMatch(ctx, org, page);
  if (!match) return null;
  const { capabilityKey, observed, value } = match;
  const quoted = new Set(observed.map((o) => o.sourceKey));
  const sources = await orgSources(ctx, org._id);
  const sent = demoToSend(capabilityKey, await demoMatches(ctx, org._id));
  const { dates } = readPlan(await planRows(ctx, org._id));
  const about: Omit<About, "plan"> = {
    company: org.name,
    capabilityKey,
    demo: sent && {
      title: sent.demo.title,
      shows: sent.demo.shows,
      reason: sent.match ? why(sent.match, "your") : null,
      url: sent.demo.url,
    },
    ownNumbers: value ? estimateValue(value).hoursHigh > 0 : false,
  };
  return {
    org,
    about,
    dates,
    film: {
      company: org.name,
      opportunity: {
        capabilityKey,
        observed: observed.map(({ excerpt, sourceKey }) => ({ excerpt, sourceKey })),
        ...(value ? { value } : {}),
      },
      sources: sources
        .filter((s) => quoted.has(s.key))
        .map(({ key, title, url, sourceType, publishedAt }) => ({
          key,
          title,
          url,
          sourceType,
          publishedAt,
        })),
      sourceCount: sources.length,
      demo: sent,
    },
  };
}

export const ASK_AGAIN = "Ask them again";
const before = (stage: string, than: (typeof STAGES)[number]) =>
  STAGES.findIndex((s) => s === stage) < STAGES.indexOf(than);

/**
 * Moves the company to match what its people answered. A yes counts from anywhere. The other two never undo
 * something one of us recorded, only what this page did itself.
 */
export async function followAnswer(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  answers: readonly (PageAnswer | null)[],
  { again, note }: { again: string | null; note: string | null },
) {
  const theirs = theirAnswer(answers);
  if (!theirs || org.stage === "won") return;
  const last = await ctx.db
    .query("pipelineEvents")
    .withIndex("by_org", (q) => q.eq("organizationId", org._id))
    .order("desc")
    .first();
  const ours = before(org.stage, "pilot_discussion") || last?.actor === CUSTOMER;
  const waiting = org.nextAction === ASK_AGAIN;
  if (theirs === "yes")
    await moveStage(
      ctx,
      org,
      "pilot_discussion",
      CUSTOMER,
      note ? `They said yes on their page. Try first: ${note}` : "They said yes on their page",
    );
  else if (theirs === "no") {
    if (ours) await moveStage(ctx, org, "lost", CUSTOMER, "They asked us not to ask again");
  } else {
    if (ours && !before(org.stage, "contacted") && org.stage !== "discovery_meeting")
      await moveStage(ctx, org, "contacted", CUSTOMER, "Not now, they said on their page");
    if (again)
      await ctx.db.patch(org._id, {
        followUpDate: again,
        nextAction: org.nextAction ?? ASK_AGAIN,
        updatedAt: Date.now(),
      });
    return;
  }
  // Nothing to ask again about after a clear answer.
  if (waiting) await ctx.db.patch(org._id, { followUpDate: null, nextAction: null });
}
