import { type Infer, v } from "convex/values";
import { createHttp } from "../domain/sources/http";
import { findBoard, readBoard } from "../domain/sources/jobs";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import type { boardResult } from "./lib/validators";
import { workflow } from "./researchWorkflow";

/** An action may run for ten minutes. A new board is only started in the first five, and takes up to four. */
const LANE_MS = 5 * 60_000;
const MAX_PASSES = 12;

/** Lanes run side by side. Each board is saved as it is read, so a restart carries on with the rest. */
export const readAll = workflow
  .define({ args: { runId: v.id("jobRuns") }, returns: v.null() })
  .handler(async (step, { runId }): Promise<null> => {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const lanes: number[] = await step.runQuery(internal.jobs.lanesLeft, { runId });
      if (!lanes.length) break;
      await Promise.all(
        lanes.map((lane) =>
          step.runAction(internal.jobReader.readLane, { runId, lane }, { retry: true }),
        ),
      );
    }
    return null;
  });

export const readLane = internalAction({
  args: { runId: v.id("jobRuns"), lane: v.number() },
  handler: async (ctx, { runId, lane }): Promise<void> => {
    const http = createHttp();
    const until = Date.now() + LANE_MS;
    while (Date.now() < until) {
      const task = await ctx.runQuery(internal.jobs.next, { runId, lane });
      if (!task) return;
      let url = task.board?.careers ?? null;
      let result: Infer<typeof boardResult>;
      try {
        const board = task.board ?? (await findBoard(http, task.domain));
        url = board.careers;
        result = board.reader
          ? { status: "read", url, ...(await readBoard(http, board)) }
          : { status: "unread", url, why: board.why ?? "no_list" };
      } catch (e) {
        const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        result = { status: "failed", url, error };
      }
      await ctx.runMutation(internal.jobs.save, { runId, id: task.id, result });
    }
  },
});
