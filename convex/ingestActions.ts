import { v } from "convex/values";
import { domainOf } from "../domain/entity";
import { createHttp } from "../domain/sources/http";
import { countTopicWorks, getWorks, listInstitutions } from "../domain/sources/openalex";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { WORKS_FROM } from "./lib/evidence";
import type { SnapshotFile } from "./lib/snapshotTypes";

const CHUNK = 40;
const REGISTRY_TYPES: Record<string, string> = {
  company: "other_company",
  education: "academic",
  facility: "research_institute",
  nonprofit: "research_institute",
};
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

/** Works through the snapshot in chunks, one organization per transaction, so a crash loses little. */
export const snapshot = internalAction({
  args: { runId: v.id("discoveryRuns"), from: v.number() },
  handler: async (ctx, { runId, from }): Promise<void> => {
    try {
      const file = (await import("../data/snapshot.json")).default as unknown as SnapshotFile;
      if (from === 0)
        await ctx.runMutation(internal.ingest.progress, {
          runId,
          total: file.organizations.length,
          queries: [`data/snapshot.json, built ${file.builtOn}`],
        });
      for (const { sources, ...identity } of file.organizations.slice(from, from + CHUNK)) {
        const go = await ctx.runMutation(internal.ingest.ingestOrg, {
          runId,
          identity,
          typeSource: "curated",
          sources,
        });
        if (!go) return;
      }
      if (from + CHUNK < file.organizations.length)
        await ctx.scheduler.runAfter(0, internal.ingestActions.snapshot, {
          runId,
          from: from + CHUNK,
        });
      else await ctx.runMutation(internal.ingest.finish, { runId, status: "completed" });
    } catch (e) {
      await ctx.runMutation(internal.ingest.progress, { runId, error: messageOf(e) });
      await ctx.runMutation(internal.ingest.finish, { runId, status: "failed" });
    }
  },
});

export const registry = internalAction({
  args: {
    runId: v.id("discoveryRuns"),
    type: v.union(
      v.literal("company"),
      v.literal("education"),
      v.literal("facility"),
      v.literal("nonprofit"),
    ),
    limit: v.number(),
    page: v.number(),
  },
  handler: async (ctx, { runId, type, limit, page }): Promise<void> => {
    const http = createHttp();
    const key = process.env.OPENALEX_API_KEY;
    const known = new Set(await ctx.runQuery(internal.ingest.knownIds, { runId }));
    let skipped = 0;
    let taken = 0;
    let failures = 0;
    let at = page;
    try {
      // Stops after 4 pages so a well-covered type can't spend the daily quota on known records.
      for (; taken < limit && at < page + 4; at++) {
        const { records, total } = await listInstitutions(http, { type, page: at, apiKey: key });
        const fresh = records.filter((r) => !known.has(r.openalexId));
        skipped += records.length - fresh.length;
        await ctx.runMutation(internal.ingest.progress, {
          runId,
          total: limit,
          known: skipped,
          queries: [
            `OpenAlex institutions, type ${type}, pages ${page} to ${at}, ${total} in total`,
          ],
        });
        for (const r of fresh.slice(0, limit - taken)) {
          taken++;
          try {
            const topicWorks = await countTopicWorks(http, r.openalexId, WORKS_FROM, key);
            const works = await getWorks(http, r.openalexId, {
              fromDate: WORKS_FROM,
              limit: 25,
              apiKey: key,
            });
            const go = await ctx.runMutation(internal.ingest.ingestOrg, {
              runId,
              identity: {
                name: r.name,
                aliases: r.aliases,
                orgType: REGISTRY_TYPES[type] ?? "other_company",
                disposition: "prospect",
                dispositionReason: null,
                website: r.website,
                domain: domainOf(r.website),
                openalexId: r.openalexId,
                rorId: r.rorId,
                city: r.city,
                country: r.country,
                worksCount: r.worksCount,
                topicWorks,
              },
              typeSource: "registry",
              sources: works.sources,
            });
            if (!go) return;
          } catch (e) {
            failures++;
            await ctx.runMutation(internal.ingest.progress, {
              runId,
              error: `${r.name}: ${messageOf(e)}`,
            });
          }
          await ctx.runMutation(internal.ingest.progress, { runId, apiCalls: http.stats.calls });
        }
        // Known records are skipped, so staying on a part-used page next time is safe and misses nothing.
        if (taken >= limit) break;
        if (records.length === 0) break;
      }
      await ctx.runMutation(internal.ingest.progress, {
        runId,
        nextPage: at,
        apiCalls: http.stats.calls,
      });
      await ctx.runMutation(internal.ingest.finish, {
        runId,
        status: failures > 0 && failures === taken ? "failed" : "completed",
      });
    } catch (e) {
      await ctx.runMutation(internal.ingest.progress, {
        runId,
        error: messageOf(e),
        nextPage: at,
        apiCalls: http.stats.calls,
      });
      await ctx.runMutation(internal.ingest.finish, { runId, status: "failed" });
    }
  },
});
