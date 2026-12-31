import { Workpool } from "@convex-dev/workpool";
import { matchesOf } from "../../domain/demoAgent";
import {
  type DemoMatch,
  isPaper,
  matchDemos,
  type PublicSource,
  readSource,
} from "../../domain/examples";
import { components, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./errors";
import { orgSources } from "./evidence";
import { demoModel } from "./models";

/** Two at a time, because a model on this computer can't keep up with more. The others wait in line. */
const readers = new Workpool(components.readers, { maxParallelism: 2, logLevel: "WARN" });

export const demoRow = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("demoChecks")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();

export const demoTrail = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("demoTrails")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();

/** Trials are left out: many name a kind of drug only to exclude patients who already had it. */
export async function storedSources(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
): Promise<PublicSource[]> {
  return (await orgSources(ctx, organizationId))
    .filter((s) => s.sourceType !== "trial")
    .map((s) => ({
      title: s.title,
      url: s.url,
      date: s.publishedAt,
      paper: isPaper(s),
      content: s.content,
    }));
}

/**
 * What the agent picked, or before it has looked, a match on the words in the stored sources and in the
 * papers read for this. It never changes a claim or a score.
 */
export async function demoMatches(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
): Promise<DemoMatch[]> {
  const row = await demoRow(ctx, organizationId);
  if (row?.agent) return matchesOf(row.agent.picks);
  return matchDemos([
    ...(await storedSources(ctx, organizationId)).map(readSource),
    ...(row?.found?.papers ?? []).map((p) => ({
      ...p,
      paper: isPaper({ sourceType: "publication", url: p.url }),
    })),
  ]);
}

export async function startDemoCheck(ctx: MutationCtx, org: Doc<"organizations">, paid: boolean) {
  const { _id: organizationId, workspaceId, openalexId } = org;
  // A model can also look through the stored sources. A match on words has already read those.
  if (!openalexId && !demoModel(paid))
    fail("CONFLICT", "There is no paper record for this organization.");
  const old = await demoRow(ctx, organizationId);
  if (old?.running) fail("CONFLICT", "Its papers are already being read.");
  const startedAt = Date.now();
  const started = { running: true, error: null, startedAt };
  const id =
    old?._id ??
    (await ctx.db.insert("demoChecks", {
      workspaceId,
      organizationId,
      readAt: null,
      found: null,
      ...started,
    }));
  if (old) await ctx.db.patch(id, started);
  await readers.enqueueAction(
    ctx,
    internal.demoAgent.read,
    { id, startedAt, openalexId, paid },
    { onComplete: internal.demos.closed, context: { id, startedAt } },
  );
}
