import { v } from "convex/values";
import { saidYes } from "../domain/journey";
import { isReady, needsFor, nextStep, PLAN_STEPS, PRICE_LENGTH } from "../domain/plans";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, type QueryCtx, query } from "./_generated/server";
import { allOrgs } from "./ingest";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { pilotFacts, planRows, readPlan } from "./lib/plans";
import { moveStage } from "./lib/stages";
import { planStep, text } from "./lib/validators";

const editors = ["admin", "analyst"] as const;
const orgArgs = { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") };
const nameOf = (key: string | null) => PLAN_STEPS.find((s) => s.key === key)?.name ?? "";

async function planOf(ctx: QueryCtx, org: Doc<"organizations">) {
  const rows = await planRows(ctx, org._id);
  const { dates, step, prices } = readPlan(rows);
  const { begun, ...facts } = await pilotFacts(ctx, org._id, rows);
  const price = step === "explore" ? prices.evaluate : prices.enterprise;
  return {
    dates,
    step,
    prices,
    needs: step ? needsFor(step, facts, price) : [],
    mayStart: saidYes(org.stage, begun),
  };
}

export const forOrg = query({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    return planOf(ctx, assertOwned(await ctx.db.get(organizationId), workspaceId));
  },
});

/** Every customer on a step, and everyone who said yes and hasn't started. */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("planSteps")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(1000);
    const started = new Set(rows.filter((r) => r.startedAt !== null).map((r) => r.organizationId));
    const orgs = (await allOrgs(ctx, workspaceId)).filter(
      (o) =>
        !o.duplicateOf &&
        o.stage !== "lost" &&
        o.stage !== "archived" &&
        (started.has(o._id) || o.stage === "pilot_discussion"),
    );
    return Promise.all(
      orgs.map(async (o) => {
        const { dates, step, needs } = await planOf(ctx, o);
        return {
          id: o._id,
          name: o.name,
          dates,
          step,
          ready: isReady(needs),
          missing: needs.filter((n) => !n.met).map((n) => n.text),
        };
      }),
    );
  },
});

/** Records the day a step began. Steps go in order, so nobody lands on a paid one by mistake. */
export const start = mutation({
  args: { ...orgArgs, step: planStep, startedAt: v.number() },
  handler: async (ctx, { workspaceId, organizationId, step, startedAt }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const { dates, step: on, mayStart } = await planOf(ctx, org);
    if (dates[step] !== null) fail("CONFLICT", `${nameOf(step)} has already begun.`);
    const due = nextStep(on);
    if (due?.key !== step) fail("CONFLICT", `${due?.name} comes first.`);
    if (step === "explore" && !mayStart) fail("CONFLICT", "They haven't said yes yet.");
    const now = Date.now();
    if (!(startedAt > 0 && startedAt <= now))
      fail("INVALID_INPUT", "Pick today or an earlier day.");
    const before = on && dates[on];
    if (before && startedAt < before)
      fail("INVALID_INPUT", `Pick a day after ${nameOf(on)} began.`);
    const change = { startedAt, actor: identity.tokenIdentifier, at: now };
    const row = await rowOf(ctx, organizationId, step);
    if (row) await ctx.db.patch(row._id, change);
    else
      await ctx.db.insert("planSteps", {
        workspaceId,
        organizationId,
        step,
        price: null,
        ...change,
      });
    if (step === "enterprise")
      await moveStage(ctx, org, "won", identity.tokenIdentifier, "Started Enterprise");
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "plan.started",
      organizationId,
      nameOf(step),
    );
  },
});

/** Takes back the last step, for a click that shouldn't have happened. A price stays. */
export const undo = mutation({
  args: orgArgs,
  handler: async (ctx, { workspaceId, organizationId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    const { step } = readPlan(await planRows(ctx, organizationId));
    const row = step && (await rowOf(ctx, organizationId, step));
    if (!row) fail("CONFLICT", "No step has begun.");
    if (row.price) await ctx.db.patch(row._id, { startedAt: null });
    else await ctx.db.delete(row._id);
    if (row.step === "enterprise" && org.stage === "won")
      await moveStage(
        ctx,
        org,
        "pilot_discussion",
        identity.tokenIdentifier,
        "Took back Enterprise",
      );
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "plan.undone",
      organizationId,
      nameOf(row.step),
    );
  },
});

/** The price they were given. Mirror publishes none, so it stays unknown until somebody types it. */
export const setPrice = mutation({
  args: { ...orgArgs, step: v.union(v.literal("evaluate"), v.literal("enterprise")), price: text },
  handler: async (ctx, { workspaceId, organizationId, step, price }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const clean = price?.trim() || null;
    if (clean && clean.length > PRICE_LENGTH)
      fail("INVALID_INPUT", `Keep the price under ${PRICE_LENGTH} characters.`);
    const row = await rowOf(ctx, organizationId, step);
    if (row && !clean && row.startedAt === null) await ctx.db.delete(row._id);
    else if (row) await ctx.db.patch(row._id, { price: clean });
    else if (clean)
      await ctx.db.insert("planSteps", {
        workspaceId,
        organizationId,
        step,
        startedAt: null,
        price: clean,
        actor: identity.tokenIdentifier,
        at: Date.now(),
      });
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "plan.priced",
      organizationId,
      `${nameOf(step)}: ${clean ? "price added" : "price removed"}`,
    );
  },
});

const rowOf = (
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  step: Doc<"planSteps">["step"],
) =>
  ctx.db
    .query("planSteps")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId).eq("step", step))
    .unique();
