import type { WorkflowId } from "@convex-dev/workflow";
import { vResultValidator } from "@convex-dev/workpool";
import { type Infer, v } from "convex/values";
import directory from "../data/job-boards.json";
import { boardFor, type JobBoard } from "../domain/jobs";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { allOrgs } from "./ingest";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { boardResult } from "./lib/validators";
import { workflow } from "./researchWorkflow";

const BOARDS = directory.boards as JobBoard[];
/** More posts than any board has matched so far. A longer list is cut and marked as partial. */
const KEEP = 60;
const editors = ["admin", "analyst"] as const;

const rowsOf = (ctx: QueryCtx, workspaceId: Id<"workspaces">) =>
  ctx.db
    .query("jobBoards")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(1000);
const rowOf = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db
    .query("jobBoards")
    .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
    .unique();
const latestRun = (ctx: QueryCtx, workspaceId: Id<"workspaces">) =>
  ctx.db
    .query("jobRuns")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .order("desc")
    .first();

type Post = Omit<
  Doc<"jobBoards">["jobs"][number],
  "department" | "workflows" | "role" | "quote"
> & { orgs: Id<"organizations">[] };

/** Every board and matching post in the workspace. Organizations that share a board share its posts. */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const run = await latestRun(ctx, workspaceId);
    const posts = new Map<string, Post>();
    const boards = (await rowsOf(ctx, workspaceId)).map(
      ({ jobs, _id, _creationTime, workspaceId: _w, ...b }) => {
        for (const { department: _d, workflows: _wf, role: _r, quote: _q, ...j } of jobs) {
          const post = posts.get(j.url);
          if (post) post.orgs.push(b.organizationId);
          else posts.set(j.url, { ...j, orgs: [b.organizationId] });
        }
        const core = jobs.filter((j) => j.kind === "core").length;
        return { ...b, core, related: jobs.length - core };
      },
    );
    return {
      run: run && {
        status: run.status,
        total: run.total,
        left: run.todo.length,
        finishedAt: run.finishedAt,
      },
      boards,
      posts: [...posts.values()],
    };
  },
});

export const get = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const run = await latestRun(ctx, workspaceId);
    const busy = run?.status === "running";
    return {
      row: await rowOf(ctx, organizationId),
      busy,
      reading: busy && run.todo.some((t) => t.orgs.includes(organizationId)),
    };
  },
});

async function put(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  organizationId: Id<"organizations">,
  result: Infer<typeof boardResult>,
) {
  const now = Date.now();
  const old = await rowOf(ctx, organizationId);
  if (result.status === "failed" && old?.status === "read") {
    await ctx.db.patch(old._id, { error: result.error, triedAt: now });
    return;
  }
  const known = new Map(old?.jobs.map((j) => [j.url, j.foundAt]));
  const first = old?.status !== "read";
  const read = result.status === "read" ? result : null;
  const row = {
    workspaceId,
    organizationId,
    status: result.status,
    why: result.status === "unread" ? result.why : null,
    url: result.url,
    open: read?.open ?? null,
    partial: read !== null && (read.partial || read.jobs.length > KEEP),
    jobs: (read?.jobs ?? []).slice(0, KEEP).map((j) => {
      const before = known.get(j.url);
      return { ...j, foundAt: before === undefined && !first ? now : (before ?? null) };
    }),
    error: result.status === "failed" ? result.error : null,
    readAt: read ? now : null,
    triedAt: now,
  };
  if (old) await ctx.db.replace(old._id, row);
  else await ctx.db.insert("jobBoards", row);
}

/** Boards on one service share a lane, so a single reader paces every request to that service. */
function laneOf(board: JobBoard | null, n: number): number {
  if (board?.reader === "workday") return 0;
  if (board?.reader && board.reader !== "sitemap" && board.reader !== "page") return 1;
  return 2 + (n % 4);
}

/** Reads one organization's job board, every board, or only the ones without a good answer yet. */
export const check = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.optional(v.id("organizations")),
    missing: v.optional(v.boolean()),
  },
  handler: async (ctx, { workspaceId, organizationId, missing }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    if ((await latestRun(ctx, workspaceId))?.status === "running")
      fail("CONFLICT", "The job boards are being read already.");
    const answered = new Set(
      missing
        ? (await rowsOf(ctx, workspaceId)).filter((r) => !r.error).map((r) => r.organizationId)
        : [],
    );
    const orgs = organizationId
      ? [assertOwned(await ctx.db.get(organizationId), workspaceId)]
      : (await allOrgs(ctx, workspaceId)).filter((o) => !o.duplicateOf && !answered.has(o._id));
    const todo = new Map<JobBoard | string, Doc<"jobRuns">["todo"][number]>();
    for (const o of orgs) {
      const board = boardFor(BOARDS, o);
      const task = todo.get(board ?? o._id);
      if (task) task.orgs.push(o._id);
      else if (board?.why)
        await put(ctx, workspaceId, o._id, {
          status: "unread",
          url: board.careers,
          why: board.why,
        });
      else if (!board && !o.domain)
        await put(ctx, workspaceId, o._id, { status: "unread", url: null, why: "no_page" });
      else todo.set(board ?? o._id, { orgs: [o._id], lane: laneOf(board, todo.size) });
    }
    if (todo.size) {
      const runId = await ctx.db.insert("jobRuns", {
        workspaceId,
        status: "running",
        workflowId: null,
        todo: [...todo.values()],
        total: todo.size,
        failed: 0,
        actor: identity.tokenIdentifier,
        startedAt: Date.now(),
        finishedAt: null,
      });
      const workflowId = await workflow.start(
        ctx,
        internal.jobReader.readAll,
        { runId },
        { onComplete: internal.jobs.onComplete, context: { runId } },
      );
      await ctx.db.patch(runId, { workflowId });
    }
    await audit(
      ctx,
      workspaceId,
      identity.tokenIdentifier,
      "jobs.checked",
      organizationId ?? "all",
      `${todo.size} job boards for ${orgs.length} organizations`,
    );
    return todo.size;
  },
});

export const stop = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const run = await latestRun(ctx, workspaceId);
    if (run?.status !== "running") fail("CONFLICT", "No job boards are being read.");
    await ctx.db.patch(run._id, { status: "stopped", finishedAt: Date.now() });
    if (run.workflowId) await workflow.cancel(ctx, run.workflowId as WorkflowId);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "jobs.stopped", run._id);
  },
});

// Steps used by the workflow in jobReader.ts.

export const lanesLeft = internalQuery({
  args: { runId: v.id("jobRuns") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    return run?.status === "running" ? [...new Set(run.todo.map((t) => t.lane))] : [];
  },
});

export const next = internalQuery({
  args: { runId: v.id("jobRuns"), lane: v.number() },
  handler: async (ctx, { runId, lane }) => {
    const run = await ctx.db.get(runId);
    const id = run?.status === "running" && run.todo.find((t) => t.lane === lane)?.orgs[0];
    const org = id ? await ctx.db.get(id) : null;
    return org && { id: org._id, board: boardFor(BOARDS, org), domain: org.domain ?? "" };
  },
});

/** Saves one board for every organization that shares it, and takes it off the list. */
export const save = internalMutation({
  args: { runId: v.id("jobRuns"), id: v.id("organizations"), result: boardResult },
  handler: async (ctx, { runId, id, result }) => {
    const run = await ctx.db.get(runId);
    const task = run?.todo.find((t) => t.orgs[0] === id);
    if (run?.status !== "running" || !task) return;
    for (const organizationId of task.orgs) await put(ctx, run.workspaceId, organizationId, result);
    await ctx.db.patch(runId, {
      todo: run.todo.filter((t) => t !== task),
      failed: run.failed + Number(result.status === "failed"),
    });
  },
});

export const onComplete = internalMutation({
  args: {
    workflowId: v.string(),
    result: vResultValidator,
    context: v.object({ runId: v.id("jobRuns") }),
  },
  handler: async (ctx, { workflowId, context }) => {
    const run = await ctx.db.get(context.runId);
    if (run?.status !== "running" || run.workflowId !== workflowId) return;
    await ctx.db.patch(run._id, {
      status: run.todo.length ? "stopped" : "done",
      finishedAt: Date.now(),
    });
  },
});
