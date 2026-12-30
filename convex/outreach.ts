import { v } from "convex/values";
import { aboutThisTry, readFeedback } from "../domain/feedback";
import { checkDraft, draftHash, draftNextTeam } from "../domain/outreach";
import { readScorecard } from "../domain/pilot";
import { inSentence } from "../domain/taxonomy";
import { axonFor, nextTeams, workName } from "../domain/teams";
import { valueProblem } from "../domain/value";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { orgSources, otherPapers } from "./lib/evidence";
import { cardsOf } from "./lib/pilots";
import { latestProposal, writeDraft, writeProposal } from "./lib/solutions";
import { advanceStage } from "./lib/stages";
import { outreachKind, text, valueInputs } from "./lib/validators";

const editors = ["admin", "analyst"] as const;
const orgArgs = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };
const draftArgs = { workspaceId: v.id("workspaces"), draftId: v.id("outreachDrafts") };

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const drafts = await ctx.db
      .query("outreachDrafts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(300);
    return Promise.all(
      drafts.map(async (d) => ({
        ...d,
        orgName: (await ctx.db.get(d.organizationId))?.name ?? "Unknown",
      })),
    );
  },
});

export const create = mutation({
  args: { ...orgArgs, kind: outreachKind, recipient: text, capabilityKey: text },
  handler: async (
    ctx,
    { workspaceId, organizationId, ...input },
  ): Promise<Id<"outreachDrafts">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (input.recipient) {
      const known = await ctx.db
        .query("contacts")
        .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
        .take(100);
      if (!known.some((c) => c.name === input.recipient))
        fail("INVALID_INPUT", "Choose a recipient from the sourced contacts, or leave it blank.");
    }
    const id = await writeDraft(ctx, org, { ...input, actor: identity.tokenIdentifier });
    if (!id) fail("CONFLICT", "Run research first. A draft needs an evidence-backed opportunity.");
    await advanceStage(ctx, org, "outreach_drafted", identity.tokenIdentifier);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "outreach.drafted", id, input.kind);
    return id;
  },
});

/** Writes to a second team, once the first one reached its target and wants to keep going. */
export const createForTeam = mutation({
  args: { ...orgArgs, first: v.number(), next: v.number() },
  handler: async (
    ctx,
    { workspaceId, organizationId, first, next },
  ): Promise<Id<"outreachDrafts">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const card = await cardsOf(ctx, organizationId).first();
    const answers = await ctx.db
      .query("feedback")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .take(100);
    const theirs = aboutThisTry(answers, card ?? undefined);
    const { liked, mayShare } = readFeedback(theirs);
    if (!card || !readScorecard(card).passed || !liked)
      fail("CONFLICT", "Wait until the first team has reached its target and wants to keep going.");
    const map = await ctx.db
      .query("teamMaps")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .unique();
    const team = nextTeams(map?.found?.teams ?? [], first).find((t) => t.at === next)?.team;
    const [work] = team?.work ?? [];
    const capability = work && axonFor(work.key);
    if (!team || !capability) fail("CONFLICT", "That team isn't on the list any more.");
    const { target, right } = readScorecard(card);
    const message = draftNextTeam({
      orgName: org.name,
      url: team.url,
      area: inSentence(workName(work.key)),
      task: capability.pilot.task,
      told: mayShare
        ? {
            questions: card.questions.length,
            target,
            right,
            quote: theirs.find((a) => a.use === "yes" && a.helped)?.helped ?? null,
          }
        : null,
    });
    const kind = "next_team" as const;
    const id = await ctx.db.insert("outreachDrafts", {
      workspaceId,
      organizationId,
      capabilityKey: capability.key,
      kind,
      recipient: null,
      ...message,
      claimRefs: [],
      status: "draft",
      origin: "rules",
      contentHash: await draftHash({ kind, recipient: null, ...message }),
      reviewNote: null,
      createdBy: identity.tokenIdentifier,
      updatedAt: Date.now(),
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "outreach.drafted", id, kind);
    return id;
  },
});

/** Any edit returns the draft to the start of review, including one that was already approved. */
export const edit = mutation({
  args: { ...draftArgs, subject: v.string(), body: v.string() },
  handler: async (ctx, { workspaceId, draftId, subject, body }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const d = assertOwned(await ctx.db.get(draftId), workspaceId);
    if (subject.length > 400 || body.length > 8000) fail("INVALID_INPUT", "The draft is too long.");
    await ctx.db.patch(draftId, {
      subject,
      body,
      status: "draft",
      origin: "edited",
      contentHash: await draftHash({ ...d, subject, body }),
      updatedAt: Date.now(),
    });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "outreach.edited", draftId);
  },
});

const issuesOf = async (
  ctx: Parameters<typeof orgSources>[0],
  d: { organizationId: Id<"organizations">; subject: string; body: string },
) =>
  checkDraft(d, [
    ...(await orgSources(ctx, d.organizationId)).map((s) => s.url),
    ...(await otherPapers(ctx, d.organizationId)),
  ]);

export const submit = mutation({
  args: draftArgs,
  handler: async (ctx, { workspaceId, draftId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const d = assertOwned(await ctx.db.get(draftId), workspaceId);
    if (d.status !== "draft" && d.status !== "rejected")
      fail("CONFLICT", "Only a draft can be submitted for review.");
    const [issue] = await issuesOf(ctx, d);
    if (issue) fail("INVALID_INPUT", `Fix this first: ${issue.message}.`);
    await ctx.db.patch(draftId, { status: "pending_review", updatedAt: Date.now() });
    const org = assertOwned(await ctx.db.get(d.organizationId), workspaceId);
    await advanceStage(ctx, org, "outreach_drafted", identity.tokenIdentifier);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "outreach.submitted", draftId);
  },
});

/** The reviewer sends back the hash of what they read, so a change made meanwhile can't be approved. */
export const decide = mutation({
  args: {
    ...draftArgs,
    decision: v.union(v.literal("approved"), v.literal("rejected")),
    contentHash: v.string(),
    note: text,
  },
  handler: async (ctx, { workspaceId, draftId, decision, contentHash, note }) => {
    const { identity } = await requireMember(ctx, workspaceId, ["reviewer"]);
    const d = assertOwned(await ctx.db.get(draftId), workspaceId);
    if (d.status !== "pending_review") fail("CONFLICT", "This draft is not waiting for review.");
    if (d.contentHash !== contentHash)
      fail("CONFLICT", "The draft changed after you opened it. Read it again.");
    const cleanNote = note?.trim().slice(0, 1000) || null;
    if (decision === "approved") {
      const [issue] = await issuesOf(ctx, d);
      if (issue) fail("CONFLICT", `This can't be approved: ${issue.message}.`);
    } else if (!cleanNote) fail("INVALID_INPUT", "Say what needs to change.");
    await ctx.db.insert("approvals", {
      workspaceId,
      organizationId: d.organizationId,
      draftId,
      decision,
      contentHash,
      subject: d.subject,
      body: d.body,
      note: cleanNote,
      actor: identity.tokenIdentifier,
      at: Date.now(),
    });
    await ctx.db.patch(draftId, { status: decision, reviewNote: cleanNote, updatedAt: Date.now() });
    if (decision === "approved") {
      const org = assertOwned(await ctx.db.get(d.organizationId), workspaceId);
      await advanceStage(ctx, org, "outreach_approved", identity.tokenIdentifier);
    }
    for (const a of await ctx.db
      .query("agentRuns")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(500))
      if (a.organizationId === d.organizationId && a.status === "awaiting_review")
        await ctx.db.patch(a._id, {
          status: "completed",
          result: `A reviewer ${decision} the message.`,
        });
    await audit(ctx, workspaceId, identity.tokenIdentifier, `outreach.${decision}`, draftId);
  },
});

/** Records that the approved text left the app by hand. Nothing here sends a message. */
export const markExported = mutation({
  args: draftArgs,
  handler: async (ctx, { workspaceId, draftId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const d = assertOwned(await ctx.db.get(draftId), workspaceId);
    if (d.status !== "approved" && d.status !== "exported")
      fail("CONFLICT", "Only an approved draft can be exported.");
    await ctx.db.patch(draftId, { status: "exported", updatedAt: Date.now() });
    await audit(ctx, workspaceId, identity.tokenIdentifier, "outreach.exported", draftId);
  },
});

export const reviewOpportunity = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    opportunityId: v.id("opportunities"),
    review: v.union(v.literal("hypothesis"), v.literal("accepted"), v.literal("dismissed")),
  },
  handler: async (ctx, { workspaceId, opportunityId, review }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(opportunityId), workspaceId);
    await ctx.db.patch(opportunityId, { review, updatedAt: Date.now() });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "opportunity.reviewed",
      opportunityId,
      review,
    );
  },
});

/** Saves a team's own numbers for the value estimate, or null to go back to the examples. */
export const setValue = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    opportunityId: v.id("opportunities"),
    value: v.union(valueInputs, v.null()),
  },
  handler: async (ctx, { workspaceId, opportunityId, value }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(opportunityId), workspaceId);
    const problem = value && valueProblem(value);
    if (problem) fail("INVALID_INPUT", problem);
    await ctx.db.patch(opportunityId, { value: value ?? undefined, updatedAt: Date.now() });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "opportunity.value_saved",
      opportunityId,
      value ? JSON.stringify(value) : "reset to examples",
    );
  },
});

export const opportunities = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("opportunities")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(1000);
    return Promise.all(
      rows.map(async (o) => {
        const org = await ctx.db.get(o.organizationId);
        return { ...o, orgName: org?.name ?? "Unknown", disposition: org?.disposition ?? "" };
      }),
    );
  },
});

export const generateProposal = mutation({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }): Promise<Id<"proposals">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const id = await writeProposal(ctx, org, identity.tokenIdentifier);
    if (!id)
      fail("CONFLICT", "Run research first. A proposal needs an evidence-backed opportunity.");
    await advanceStage(ctx, org, "pilot_proposed", identity.tokenIdentifier);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "proposal.generated", id);
    return id;
  },
});

/** Saves an edited section as a new version. Earlier versions stay. */
export const editProposalSection = mutation({
  args: { ...orgArgs, version: v.number(), key: v.string(), body: v.string() },
  handler: async (ctx, { workspaceId, organizationId, version, key, body }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const last = await latestProposal(ctx, organizationId);
    if (!last) fail("NOT_FOUND", "There is no proposal to edit.");
    if (last.version !== version) fail("CONFLICT", "A newer version exists. Reload and try again.");
    if (!last.sections.some((s) => s.key === key)) fail("INVALID_INPUT", "Unknown section.");
    if (!body.trim() || body.length > 12000)
      fail("INVALID_INPUT", "A section needs 1 to 12,000 characters.");
    const { _id, _creationTime, ...rest } = last;
    const id = await ctx.db.insert("proposals", {
      ...rest,
      version: version + 1,
      sections: last.sections.map((s) => (s.key === key ? { ...s, body } : s)),
      origin: "edited",
      createdBy: identity.tokenIdentifier,
      at: Date.now(),
    });
    await advanceStage(ctx, org, "pilot_proposed", identity.tokenIdentifier);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "proposal.edited", id, key);
  },
});
