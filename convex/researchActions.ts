import { v } from "convex/values";
import { dedupeSources, sourceKey } from "../domain/profile";
import { createHttp } from "../domain/sources/http";
import { countTopicWorks, getInstitutions, getWorks } from "../domain/sources/openalex";
import { getEuropePmc, getNihGrants, getTrials } from "../domain/sources/registries";
import type { AdapterResult, RawContact, RawSource } from "../domain/sources/types";
import { getWebsite } from "../domain/sources/website";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { WORKS_FROM } from "./lib/evidence";

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 240);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The three agents that read public sources. One provider being down is a warning, not a failure: the
 * evidence already stored is still used, and the run says what was missing.
 */
export const gather = internalAction({
  args: {
    runId: v.id("researchRuns"),
    agent: v.union(v.literal("organization"), v.literal("scientific"), v.literal("commercial")),
  },
  handler: async (ctx, { runId, agent }): Promise<null> => {
    const job = await ctx.runMutation(internal.research.beginAgent, { runId, agent });
    if (!job) return null;
    const { agentRunId, org, fresh, mode, extracted } = job;
    const log = (text: string) => ctx.runMutation(internal.research.log, { agentRunId, text });
    try {
      const http = createHttp();
      const sources: RawSource[] = [];
      const contacts: RawContact[] = [];
      const warnings: string[] = [];
      const identity: {
        worksCount?: number;
        topicWorks?: number;
        city?: string | null;
        country?: string | null;
      } = {};
      const read = async (label: string, run: () => Promise<AdapterResult>) => {
        await log(`Reading ${label}`);
        try {
          const r = await run();
          sources.push(...r.sources);
          contacts.push(...r.contacts);
          await log(`${label}: ${plural(r.sources.length, "record")} kept of ${r.found} found`);
        } catch (e) {
          warnings.push(`${label} could not be read: ${messageOf(e)}`);
          await log(`${label} could not be read. Stored records are used instead`);
        }
      };
      const key = process.env.OPENALEX_API_KEY;
      const openalexId = org.openalexId;
      if (!fresh) await log("Using stored public records only, as requested");
      else if (agent === "organization") {
        if (openalexId)
          try {
            await log("Checking the OpenAlex institution record");
            const [record] = await getInstitutions(http, [openalexId], key);
            identity.topicWorks = await countTopicWorks(http, openalexId, WORKS_FROM, key);
            if (record) {
              if (record.worksCount !== null) identity.worksCount = record.worksCount;
              identity.city = record.city;
              identity.country = record.country;
            }
            await log(
              `${plural(identity.topicWorks, "computational drug discovery work")} since ${WORKS_FROM.slice(0, 4)}`,
            );
          } catch (e) {
            warnings.push(`OpenAlex could not be read: ${messageOf(e)}`);
          }
        const domain = org.domain;
        if (domain) await read("Official website", () => getWebsite(http, domain));
        else warnings.push("No official website is on record");
      } else if (agent === "scientific") {
        if (openalexId)
          await read("OpenAlex", () =>
            getWorks(http, openalexId, { limit: 50, fromDate: WORKS_FROM, apiKey: key }),
          );
        await read("Europe PMC", () => getEuropePmc(http, org.name));
      } else {
        const today = new Date().toISOString().slice(0, 10);
        await read("NIH RePORTER", () => getNihGrants(http, org.name, today));
        await read("ClinicalTrials.gov", () => getTrials(http, org.name));
      }
      const { unique, duplicates } = dedupeSources(sources);
      if (duplicates) await log(`Dropped ${plural(duplicates, "repeated record")}`);
      const stored = await ctx.runMutation(internal.research.saveGathered, {
        agentRunId,
        sources: unique,
        contacts: contacts.slice(0, 200),
        identity,
        toolCalls: http.stats.calls,
      });
      let modelText = "";
      if (agent === "scientific" && mode === "model" && !extracted) {
        await log("Asking the model to label passages the keyword rules may have missed");
        const pool = (await ctx.runQuery(internal.research.modelSources, { runId })).sort(
          (a, b) =>
            Number(b.attribution === "lead") - Number(a.attribution === "lead") ||
            sourceKey(a).localeCompare(sourceKey(b)),
        );
        const r = await ctx.runAction(internal.ai.extract, {
          agentRunId,
          sources: pool.slice(0, 12),
        });
        await ctx.runMutation(internal.research.saveModelClaims, {
          agentRunId,
          claims: r.claims,
          rejected: r.rejected,
        });
        if (r.warning) warnings.push(r.warning);
        else modelText = ` The model proposed ${plural(r.claims.length, "claim")} for checking.`;
      }
      await ctx.runMutation(internal.research.endAgent, {
        agentRunId,
        warnings,
        result: `${fresh ? `${stored.added} new and ${stored.updated} refreshed public records` : `${stored.total} stored public records used`}.${modelText}`,
      });
    } catch (e) {
      await ctx.runMutation(internal.research.recordError, { agentRunId, error: messageOf(e) });
      throw e;
    }
    return null;
  },
});
