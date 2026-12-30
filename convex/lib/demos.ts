import { type DemoMatch, isPaper, matchDemos, readSource } from "../../domain/examples";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./errors";
import { orgSources } from "./evidence";

/** A check that hasn't finished by now is closed as failed, so it can't block the next one. */
const EXPIRY_MS = 5 * 60_000;

export const demoRow = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("demoChecks")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();

/** From the stored sources and from the papers read for this. It never changes a claim or a score. */
export async function demoMatches(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
): Promise<DemoMatch[]> {
  const row = await demoRow(ctx, organizationId);
  // Trials are left out: many name a kind of drug only to exclude patients who already had it.
  const stored = (await orgSources(ctx, organizationId)).filter((s) => s.sourceType !== "trial");
  return matchDemos([
    ...stored.map((s) =>
      readSource({
        title: s.title,
        url: s.url,
        date: s.publishedAt,
        paper: isPaper(s),
        content: s.content,
      }),
    ),
    ...(row?.found?.papers ?? []).map((p) => ({
      ...p,
      paper: isPaper({ sourceType: "publication", url: p.url }),
    })),
  ]);
}

export async function startDemoCheck(ctx: MutationCtx, org: Doc<"organizations">) {
  const { _id: organizationId, workspaceId, openalexId } = org;
  if (!openalexId) fail("CONFLICT", "There is no paper record for this organization.");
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
  await ctx.scheduler.runAfter(0, internal.demos.read, { id, startedAt, openalexId });
  await ctx.scheduler.runAfter(EXPIRY_MS, internal.demos.finish, {
    id,
    startedAt,
    error: "Reading its papers took too long and was stopped.",
  });
}
