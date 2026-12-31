"use node";
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { AI_MODEL, AI_MODEL_NAME, callReserveMicros } from "../domain/budget";
import { findDemos, type Model, type Reply } from "../domain/demoAgent";
import { isPaper, onDesign, readSource } from "../domain/examples";
import { openLibrary } from "../domain/library";
import { createHttp } from "../domain/sources/http";
import { getDemoPapers, whyUnread } from "../domain/sources/openalex";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, internalAction } from "./_generated/server";
import { paidCall, textOf } from "./lib/claude";
import { demoModel, localModelUrl } from "./lib/models";

const YEARS = 5;
/** Convex stops an action after ten minutes. This leaves time to save what was found. */
const LIMIT_MS = 7 * 60_000;
/** Calls to the model at one time. It is how many the model on this computer has room for. */
const AT_ONCE = 4;
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Ends a check with a message for the person who asked for it. */
class Stopped extends Error {}
const LOADING = "The AI model on this computer is still loading. Try again in a minute.";

/** Lets through a few jobs at a time. The others wait, first come first served. */
function inTurn(atOnce: number) {
  const waiting: (() => void)[] = [];
  let free = atOnce;
  return async <R>(job: () => Promise<R>): Promise<R> => {
    if (free > 0) free--;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

const replyOf = (m: Anthropic.Message): Reply => ({
  content: m.content,
  calls: m.content.flatMap((b) =>
    b.type === "tool_use" ? [{ id: b.id, name: b.name, input: b.input }] : [],
  ),
  text: textOf(m),
});

type Asked = Parameters<Model>[0];
const messageOf = ({ system, turns, tools }: Asked) => ({
  system,
  messages: turns as Anthropic.MessageParam[],
  ...(tools.length ? { tools: tools as Anthropic.Tool[] } : {}),
});

/** How much an answer may vary. Claude no longer takes this, so its library doesn't know it. */
const steady = (temperature: number) => ({ temperature });

/** A model served by llama.cpp on this computer, which speaks the same language as Claude. */
async function localModel(): Promise<{ name: string; ask: Model }> {
  const client = new Anthropic({
    apiKey: "local",
    baseURL: localModelUrl(),
    maxRetries: 0,
    timeout: 180_000,
  });
  const [served] = (await client.models.list({}, { timeout: 5_000 })).data;
  if (!served) throw new Stopped(LOADING);
  return {
    name: served.id,
    ask: async (asked) =>
      replyOf(
        await client.messages.create({
          ...messageOf(asked),
          ...steady(asked.job === "search" ? 0.3 : 0),
          model: served.id,
          max_tokens: { search: 600, read: 400, check: 8 }[asked.job],
          thinking: { type: "enabled", budget_tokens: 0 },
        }),
      ),
  };
}

function claude(ctx: ActionCtx, workspaceId: Id<"workspaces">): { name: string; ask: Model } {
  return {
    name: AI_MODEL_NAME,
    ask: async (asked) => {
      const { system, turns, tools, job } = asked;
      // Its thinking counts too, so even a one-word answer needs room.
      const max_tokens = job === "check" ? 1_000 : 2_000;
      const micros = callReserveMicros(JSON.stringify([system, turns, tools]).length, max_tokens);
      const usageId = await ctx.runMutation(internal.budget.reserveCall, { workspaceId, micros });
      if (!usageId)
        throw new Stopped("The AI budget is used up, so it stopped before it was done.");
      return replyOf(
        await paidCall(ctx, usageId, {
          ...messageOf(asked),
          model: AI_MODEL,
          max_tokens,
          output_config: { effort: "low" },
          // Each turn of the search repeats the ones before it, and those are cheaper from the cache.
          ...(job === "search" ? { cache_control: { type: "ephemeral" as const } } : {}),
        }),
      );
    },
  };
}

function whyStopped(e: unknown, local: boolean): string {
  if (e instanceof Stopped) return e.message;
  // A timeout is also a kind of connection error, so it comes first.
  if (e instanceof Anthropic.APIConnectionTimeoutError)
    return "The AI model took too long to answer.";
  if (e instanceof Anthropic.APIConnectionError)
    return local
      ? "The AI model on this computer isn't running. Start it with npm run model, then check again."
      : "The AI model could not be reached.";
  if (e instanceof Anthropic.APIError && e.status)
    return local && e.status === 503
      ? LOADING
      : `The AI model answered with an error (${e.status}).`;
  return `The search stopped with an error. ${e instanceof Error ? e.message.slice(0, 200) : ""}`.trim();
}

/**
 * Gets an organization's papers and has the agent look through them. Without a model it only keeps what the
 * papers say, for a match on words.
 */
export const read = internalAction({
  args: {
    id: v.id("demoChecks"),
    startedAt: v.number(),
    openalexId: v.union(v.string(), v.null()),
    paid: v.boolean(),
  },
  handler: async (ctx, { id, startedAt, openalexId, paid }): Promise<void> => {
    const until = Date.now() + LIMIT_MS;
    const from = new Date(startedAt);
    from.setUTCFullYear(from.getUTCFullYear() - YEARS);
    const since = day(from);
    let papers: Awaited<ReturnType<typeof getDemoPapers>> = [];
    try {
      if (openalexId)
        papers = await getDemoPapers(
          createHttp(),
          openalexId,
          // Some journals date a paper months ahead. Those are left for a later check.
          { from: since, to: day(new Date(startedAt)) },
          process.env.OPENALEX_API_KEY,
        );
    } catch (e) {
      await ctx.runMutation(internal.demos.finish, { id, startedAt, error: whyUnread(e) });
      return;
    }
    const said = papers.filter(onDesign).flatMap((p) => {
      const { paper: _, ...reading } = readSource({ ...p, paper: true });
      return reading.marks.length ? [reading] : [];
    });
    const done = { id, startedAt, ...(openalexId ? { found: { since, papers: said } } : {}) };
    const team = await ctx.runQuery(internal.demos.library, { id, startedAt });
    const kind = demoModel(paid);
    const library = openLibrary([
      ...(team?.stored ?? []),
      ...papers.map((p) => ({ ...p, paper: isPaper({ sourceType: "publication", url: p.url }) })),
    ]);
    if (!team || !kind || !library.items.length) {
      await ctx.runMutation(internal.demos.finish, done);
      return;
    }

    const local = kind === "local";
    /** Why no more calls can be made. The ones still in line are then not worth asking or paying for. */
    let over: unknown = null;
    try {
      const { name, ask } = local ? await localModel() : claude(ctx, team.workspaceId);
      const search = { model: name, local, papers: library.items.length };
      const trail = await ctx.runMutation(internal.demos.begin, { id, startedAt, ...search });
      if (!trail) return;
      const turn = inTurn(AT_ONCE);
      // One write at a time, so the steps are kept in the order they happened.
      let saved: Promise<boolean> = Promise.resolve(true);
      const outcome = await findDemos({
        who: team.who,
        library,
        model: (asked) =>
          turn(async () => {
            if (over) throw over;
            return ask(asked).catch((e: unknown) => {
              if (e instanceof Stopped) over = e;
              throw e;
            });
          }),
        onStep: async (step) => {
          saved = saved.then(
            (open) => open && ctx.runMutation(internal.demos.step, { trail, step }),
          );
          return (await saved) && !over && Date.now() < until;
        },
      });
      if (over) throw over;
      // Nothing found in a search that was cut short must not replace what an earlier one found.
      if (!outcome.picks.length && Date.now() >= until)
        throw new Stopped("Reading its papers took too long, so it was stopped.");
      const agent = { ...search, at: Date.now(), ...outcome };
      await ctx.runMutation(internal.demos.finish, { ...done, agent });
    } catch (e) {
      over = e;
      await ctx.runMutation(internal.demos.finish, { ...done, error: whyStopped(e, local) });
    }
  },
});
