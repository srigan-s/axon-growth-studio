import { v } from "convex/values";
import { companyFacts, parseAbout, parseAiClaims, readableByAi, readingAsk } from "../domain/ai";
import { RESEARCH_MODEL_NAME } from "../domain/budget";
import { dedupeSources } from "../domain/profile";
import { createHttp } from "../domain/sources/http";
import { countTopicWorks, getInstitutions, getWorks } from "../domain/sources/openalex";
import { getEuropePmc, getNihGrants, getTrials } from "../domain/sources/registries";
import type { AdapterResult, RawContact, RawSource } from "../domain/sources/types";
import { getWebsite } from "../domain/sources/website";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { WORKS_FROM } from "./lib/evidence";
import { askModel } from "./lib/openai";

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
    const { agentRunId, org, fresh, mode, asked } = job;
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
      let topics: { name: string; works: number }[] = [];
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
              topics = record.topics;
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
      const useAi = mode === "model" && !asked;
      const docs = useAi
        ? readableByAi(await ctx.runQuery(internal.research.modelSources, { runId, agent }))
        : [];
      const facts =
        useAi && agent === "organization" && (topics.length || docs.length)
          ? companyFacts({ ...org, ...identity, topics })
          : null;
      if (docs.length || facts) {
        const jobs = [
          ...(facts ? ["describing them in plain words"] : []),
          ...(docs.length
            ? [`reading ${plural(docs.length, "record")} for work the word search missed`]
            : []),
        ];
        await log(`${RESEARCH_MODEL_NAME} is ${jobs.join(" and ")}`);
        const ask = readingAsk(org.name, docs, facts);
        const reply = await askModel(ctx, agentRunId, ask);
        const about = facts ? parseAbout(reply.text, ask.prompt) : null;
        const found = docs.length ? parseAiClaims(reply.text, docs) : null;
        if (about || found)
          await ctx.runMutation(internal.research.saveReading, {
            agentRunId,
            ...(found ?? { claims: [], rejected: 0 }),
            about,
          });
        if (about) modelText += " The AI described them in plain words.";
        if (found)
          modelText += found.claims.length
            ? ` The AI proposed ${plural(found.claims.length, "more claim")} for checking.`
            : " The AI found nothing the word search missed.";
        if (reply.warning) warnings.push(reply.warning);
        else if (docs.length && !found)
          warnings.push("The AI gave no usable reply, so rules were used instead");
        else if (facts && !about)
          await log("The AI's description did not pass the checks, so it was not used");
      }
      await ctx.runMutation(internal.research.endAgent, {
        agentRunId,
        warnings,
        result: `${
          !fresh
            ? `${stored.total} stored public records used`
            : stored.added || stored.updated
              ? `${stored.added} new and ${stored.updated} refreshed public records`
              : "No new public records"
        }.${modelText}`,
      });
    } catch (e) {
      await ctx.runMutation(internal.research.recordError, { agentRunId, error: messageOf(e) });
      throw e;
    }
    return null;
  },
});

const THINKING = {
  verification: "is taking a second look at every claim the AI proposed",
  fit: "is putting the score into plain words",
  architect: "is writing questions about their own work",
  outreach: "is writing the message",
};

/**
 * Asks the model on behalf of an agent that decides. The answer is only stored: the agent checks it and
 * decides in its own step, with or without one.
 */
export const think = internalAction({
  args: {
    runId: v.id("researchRuns"),
    agent: v.union(
      v.literal("verification"),
      v.literal("fit"),
      v.literal("architect"),
      v.literal("outreach"),
    ),
  },
  handler: async (ctx, { runId, agent }): Promise<null> => {
    const job = await ctx.runMutation(internal.research.beginAgent, { runId, agent });
    if (job?.mode !== "model" || job.asked) return null;
    const { agentRunId } = job;
    const question = await ctx.runQuery(internal.research.preview, { runId, agent });
    if (!question) return null;
    await ctx.runMutation(internal.research.log, {
      agentRunId,
      text: `${RESEARCH_MODEL_NAME} ${THINKING[agent]}`,
    });
    const { text: answer, warning } = await askModel(ctx, agentRunId, question.ask);
    await ctx.runMutation(internal.research.saveAnswer, {
      agentRunId,
      about: question.about,
      answer,
      warning,
    });
    return null;
  },
});
