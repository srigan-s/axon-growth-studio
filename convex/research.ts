import type { WorkflowId } from "@convex-dev/workflow";
import { vResultValidator } from "@convex-dev/workpool";
import { v } from "convex/values";
import {
  type Asked,
  NO_LOOK,
  noteAsk,
  parseNote,
  parseSecondLook,
  secondLookAsk,
} from "../domain/ai";
import { RESEARCH_MODEL } from "../domain/budget";
import { rankContacts } from "../domain/contacts";
import type { SourceDoc } from "../domain/extraction";
import { checkDraft } from "../domain/outreach";
import { claimRef, PIPELINE_VERSION, toDoc } from "../domain/profile";
import { DIMENSION_LABELS } from "../domain/scoring";
import { verifyClaim } from "../domain/verification";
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
import { admitModelRun, aiLimit, readBudget } from "./budget";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { demoRow, startDemoCheck } from "./lib/demos";
import { fail } from "./lib/errors";
import {
  factsOf,
  latestAssessment,
  orgSources,
  profileOf,
  saveSources,
  sizeBand,
  writeAssessment,
  writeClaims,
} from "./lib/evidence";
import { demoModel, hasResearchKey } from "./lib/models";
import {
  type Answer,
  messageFor,
  questionsFor,
  writeDraft,
  writeOpportunities,
  writeProposal,
} from "./lib/solutions";
import { advanceStage } from "./lib/stages";
import { agentName, extractedClaim, rawContact, rawSource, text } from "./lib/validators";
import { workflow } from "./researchWorkflow";

/** Live research reads its papers for a fitting demo again after this long. */
const DEMOS_FRESH_MS = 7 * 24 * 60 * 60_000;

const AGENTS = [
  "organization",
  "scientific",
  "commercial",
  "verification",
  "fit",
  "architect",
  "outreach",
] as const;
/** Below this observed fit no message is drafted automatically. A person can still write one. */
const MIN_DRAFT_FIT = 25;
const AGENT_ACTOR = "system:research-agent";
const AGENT_MESSAGE = { kind: "pilot_invitation", recipient: null, capabilityKey: null } as const;
const editors = ["admin", "analyst"] as const;

const agentsOf = (ctx: QueryCtx, runId: Id<"researchRuns">) =>
  ctx.db
    .query("agentRuns")
    .withIndex("by_run", (q) => q.eq("runId", runId))
    .take(20);

async function launch(ctx: MutationCtx, runId: Id<"researchRuns">, ai: boolean) {
  const id = await workflow.start(
    ctx,
    internal.researchWorkflow.research,
    { runId, ai },
    { onComplete: internal.research.onComplete, context: { runId } },
  );
  await ctx.db.patch(runId, { workflowId: id });
}

export const start = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    fresh: v.boolean(),
    /** Left out, the agents use AI whenever a key is set and a limit allows it. */
    mode: v.optional(v.union(v.literal("rules"), v.literal("model"))),
  },
  handler: async (
    ctx,
    { workspaceId, organizationId, fresh, mode: chosen },
  ): Promise<Id<"researchRuns">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (org.duplicateOf) fail("CONFLICT", "This record was merged into another organization.");
    if (org.researchStatus === "running")
      fail("CONFLICT", "Research is already running for this organization.");
    const limit = hasResearchKey() ? aiLimit(await readBudget(ctx, workspaceId)) : null;
    const mode = chosen ?? (hasResearchKey() && !limit ? "model" : "rules");
    if (mode === "model") await admitModelRun(ctx, workspaceId, "OPENAI_API_KEY");
    const actor = identity.tokenIdentifier;
    const runId = await ctx.db.insert("researchRuns", {
      workspaceId,
      organizationId,
      status: "running",
      fresh,
      mode,
      workflowId: null,
      warnings: limit && !chosen ? [`${limit}, so rules were used instead`] : [],
      fitBefore: org.observedFit,
      fitAfter: null,
      coverageBefore: org.coverage,
      coverageAfter: null,
      costMicros: 0,
      error: null,
      actor,
      startedAt: Date.now(),
      finishedAt: null,
    });
    for (const [order, agent] of AGENTS.entries())
      await ctx.db.insert("agentRuns", {
        workspaceId,
        organizationId,
        runId,
        agent,
        order,
        status: "pending",
        steps: [],
        toolCalls: 0,
        sources: 0,
        claimsExtracted: 0,
        claimsRejected: 0,
        model: null,
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        attempts: 0,
        result: null,
        error: null,
        startedAt: null,
        finishedAt: null,
        contacts: [],
        claims: [],
      });
    await ctx.db.patch(organizationId, { researchStatus: "running" });
    await advanceStage(ctx, org, "research_pending", actor);
    const paid = mode === "model";
    await launch(ctx, runId, paid);
    if (fresh && (org.openalexId || demoModel(paid))) {
      const read = await demoRow(ctx, organizationId);
      const last = demoModel(paid) ? read?.agent?.at : read?.readAt;
      if (!read?.running && (last ?? 0) < Date.now() - DEMOS_FRESH_MS)
        await startDemoCheck(ctx, org, paid);
    }
    await audit(ctx, workspaceId, actor, "research.started", organizationId, mode);
    return runId;
  },
});

async function closeRun(
  ctx: MutationCtx,
  run: Doc<"researchRuns">,
  status: "failed" | "cancelled",
  error: string | null,
) {
  for (const a of await agentsOf(ctx, run._id))
    if (a.status === "running" || a.status === "pending")
      await ctx.db.patch(a._id, {
        // An agent that never began did not fail. It just never got its turn.
        status: status === "failed" && a.status === "pending" ? "cancelled" : status,
        error: a.status === "running" ? (a.error ?? error) : null,
        finishedAt: Date.now(),
      });
  await ctx.db.patch(run._id, { status, error, finishedAt: Date.now() });
  await ctx.db.patch(run.organizationId, { researchStatus: status });
}

export const cancel = mutation({
  args: { workspaceId: v.id("workspaces"), runId: v.id("researchRuns") },
  handler: async (ctx, { workspaceId, runId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const run = assertOwned(await ctx.db.get(runId), workspaceId);
    if (run.status !== "running") fail("CONFLICT", "This run has already finished.");
    await closeRun(ctx, run, "cancelled", null);
    if (run.workflowId) await workflow.cancel(ctx, run.workflowId as WorkflowId);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "research.cancelled", runId);
  },
});

/** Picks up where a failed or cancelled run stopped. Finished agents are not repeated. */
export const retry = mutation({
  args: { workspaceId: v.id("workspaces"), runId: v.id("researchRuns") },
  handler: async (ctx, { workspaceId, runId }) => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const run = assertOwned(await ctx.db.get(runId), workspaceId);
    if (run.status !== "failed" && run.status !== "cancelled")
      fail("CONFLICT", "Only a failed or cancelled run can be retried.");
    const org = assertOwned(await ctx.db.get(run.organizationId), workspaceId);
    if (org.researchStatus === "running")
      fail("CONFLICT", "Research is already running for this organization.");
    for (const a of await agentsOf(ctx, runId))
      if (a.status === "failed" || a.status === "cancelled")
        await ctx.db.patch(a._id, { status: "pending", error: null, finishedAt: null });
    await ctx.db.patch(runId, { status: "running", error: null, finishedAt: null });
    await ctx.db.patch(org._id, { researchStatus: "running" });
    await launch(ctx, runId, run.mode === "model");
    await audit(ctx, workspaceId, identity.tokenIdentifier, "research.retried", runId);
  },
});

const summary = ({ contacts: _c, claims: _cl, ai: _ai, ...a }: Doc<"agentRuns">) => a;

export const runs = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("researchRuns")
      .withIndex("by_workspace_started", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(60);
    return Promise.all(
      rows.map(async (r) => ({
        ...r,
        orgName: (await ctx.db.get(r.organizationId))?.name ?? "Unknown",
        agents: (await agentsOf(ctx, r._id)).map(summary),
      })),
    );
  },
});

export const forOrg = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, { workspaceId, organizationId }) => {
    await requireMember(ctx, workspaceId);
    assertOwned(await ctx.db.get(organizationId), workspaceId);
    const run = await ctx.db
      .query("researchRuns")
      .withIndex("by_org", (q) => q.eq("organizationId", organizationId))
      .order("desc")
      .first();
    return run ? { ...run, agents: (await agentsOf(ctx, run._id)).map(summary) } : null;
  },
});

// Steps used by the workflow.

type Job = {
  agentRunId: Id<"agentRuns">;
  fresh: boolean;
  mode: "rules" | "model";
  /** A model was already paid for this agent, so it is not asked again. */
  asked: boolean;
  org: Pick<
    Doc<"organizations">,
    "name" | "orgType" | "openalexId" | "domain" | "city" | "country" | "worksCount" | "topicWorks"
  >;
};

async function begin(
  ctx: MutationCtx,
  runId: Id<"researchRuns">,
  agent: Doc<"agentRuns">["agent"],
  /** Carries on after the question to the model, which already counted this attempt. */
  goesOn = false,
) {
  const run = await ctx.db.get(runId);
  if (run?.status !== "running") return null;
  const a = (await agentsOf(ctx, runId)).find((x) => x.agent === agent);
  if (!a || a.status === "completed" || a.status === "awaiting_review") return null;
  const org = await ctx.db.get(run.organizationId);
  if (!org) return null;
  await ctx.db.patch(a._id, {
    status: "running",
    attempts: goesOn && a.status === "running" ? a.attempts : a.attempts + 1,
    startedAt: a.startedAt ?? Date.now(),
    error: null,
  });
  return { run, org, agentRun: a };
}

export const beginAgent = internalMutation({
  args: { runId: v.id("researchRuns"), agent: agentName },
  handler: async (ctx, { runId, agent }): Promise<Job | null> => {
    const b = await begin(ctx, runId, agent);
    if (!b) return null;
    const { name, orgType, openalexId, domain, city, country, worksCount, topicWorks } = b.org;
    return {
      agentRunId: b.agentRun._id,
      fresh: b.run.fresh,
      mode: b.run.mode,
      asked: b.agentRun.model !== null,
      org: { name, orgType, openalexId, domain, city, country, worksCount, topicWorks },
    };
  },
});

const addStep = (a: Doc<"agentRuns">, line: string) =>
  [...a.steps, { at: Date.now(), text: line.slice(0, 300) }].slice(-40);

export const log = internalMutation({
  args: { agentRunId: v.id("agentRuns"), text: v.string() },
  handler: async (ctx, { agentRunId, text: line }) => {
    const a = await ctx.db.get(agentRunId);
    if (a?.status === "running") await ctx.db.patch(agentRunId, { steps: addStep(a, line) });
  },
});

export const recordError = internalMutation({
  args: { agentRunId: v.id("agentRuns"), error: v.string() },
  handler: async (ctx, { agentRunId, error }) => {
    const a = await ctx.db.get(agentRunId);
    if (a?.status === "running")
      await ctx.db.patch(agentRunId, {
        error,
        steps: addStep(a, `Attempt ${a.attempts} failed: ${error}`),
      });
  },
});

export const saveGathered = internalMutation({
  args: {
    agentRunId: v.id("agentRuns"),
    sources: v.array(rawSource),
    contacts: v.array(rawContact),
    identity: v.object({
      worksCount: v.optional(v.number()),
      topicWorks: v.optional(v.number()),
      city: v.optional(text),
      country: v.optional(text),
    }),
    toolCalls: v.number(),
  },
  handler: async (ctx, { agentRunId, sources, contacts, identity, toolCalls }) => {
    const a = await ctx.db.get(agentRunId);
    const org = a ? await ctx.db.get(a.organizationId) : null;
    if (a?.status !== "running" || !org) return { added: 0, updated: 0, total: 0 };
    if (Object.keys(identity).length)
      await ctx.db.patch(org._id, {
        ...identity,
        ...(identity.worksCount === undefined ? {} : { sizeBand: sizeBand(identity.worksCount) }),
      });
    const saved = await saveSources(ctx, org, sources);
    await ctx.db.patch(agentRunId, {
      contacts,
      sources: sources.length,
      toolCalls: a.toolCalls + toolCalls,
    });
    return { ...saved, total: (await orgSources(ctx, org._id)).length };
  },
});

const READS = {
  organization: ["website"],
  scientific: ["publication"],
  commercial: ["grant", "trial"],
} as const;

/** What a reading agent shows the model: led or running work first, then the newest. */
export const modelSources = internalQuery({
  args: {
    runId: v.id("researchRuns"),
    agent: v.union(v.literal("organization"), v.literal("scientific"), v.literal("commercial")),
  },
  handler: async (ctx, { runId, agent }): Promise<SourceDoc[]> => {
    const run = await ctx.db.get(runId);
    if (!run) return [];
    const types: readonly string[] = READS[agent];
    return (await orgSources(ctx, run.organizationId))
      .filter((s) => types.includes(s.sourceType))
      .sort(
        (a, b) =>
          Number(b.attribution === "lead") - Number(a.attribution === "lead") ||
          Number(b.active ?? false) - Number(a.active ?? false) ||
          (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") ||
          a.key.localeCompare(b.key),
      )
      .slice(0, 20)
      .map(toDoc);
  },
});

export const saveReading = internalMutation({
  args: {
    agentRunId: v.id("agentRuns"),
    claims: v.array(extractedClaim),
    rejected: v.number(),
    about: text,
  },
  handler: async (ctx, { agentRunId, claims, rejected, about }) => {
    const a = await ctx.db.get(agentRunId);
    if (a?.status !== "running") return;
    await ctx.db.patch(agentRunId, {
      claims,
      claimsExtracted: claims.length + rejected,
      claimsRejected: rejected,
    });
    if (about)
      await ctx.db.patch(a.organizationId, {
        about: { text: about, model: a.model ?? RESEARCH_MODEL },
      });
  },
});

/** Claims a model proposed in this run whose quote was found in the source. Only the meaning is left to judge. */
async function proposals(ctx: QueryCtx, run: Doc<"researchRuns">) {
  const sources = new Map((await orgSources(ctx, run.organizationId)).map((s) => [s.key, s]));
  return (await agentsOf(ctx, run._id))
    .flatMap((a) => a.claims)
    .flatMap((c) => {
      const s = sources.get(c.sourceId);
      return s && verifyClaim(c, toDoc(s)).status === "eligible"
        ? [{ ...c, ref: claimRef(c), source: s.sourceType as string, title: s.title }]
        : [];
    });
}

/** Whether the agent may write to this organization, and its earlier message if it may still change that. */
async function draftPlan(ctx: QueryCtx, org: Doc<"organizations">) {
  const live = (
    await ctx.db
      .query("outreachDrafts")
      .withIndex("by_org", (q) => q.eq("organizationId", org._id))
      .take(200)
  ).filter((d) => d.status !== "rejected");
  // Only the agent's own untouched, undecided draft may be rewritten from newer evidence.
  const own =
    live.find(
      (d) =>
        d.createdBy === AGENT_ACTOR &&
        d.origin !== "edited" &&
        (d.status === "draft" || d.status === "pending_review"),
    ) ?? null;
  const open = live.length > 0 && !own;
  // A weak match is still shown in the directory, but nobody should be asked to write to it.
  const poorFit = org.observedFit === null || org.observedFit < MIN_DRAFT_FIT;
  return { own, open, poorFit, allowed: !open && !poorFit && org.disposition === "prospect" };
}

/** What an agent asks the model before it decides. Null when there is nothing to ask. */
export const preview = internalQuery({
  args: { runId: v.id("researchRuns"), agent: agentName },
  handler: async (ctx, { runId, agent }): Promise<Asked | null> => {
    const run = await ctx.db.get(runId);
    const org = run && (await ctx.db.get(run.organizationId));
    if (!org) return null;
    if (agent === "verification") {
      const found = await proposals(ctx, run);
      return found.length
        ? { about: JSON.stringify(found.map((c) => c.ref)), ask: secondLookAsk(org.name, found) }
        : null;
    }
    if (agent === "outreach") {
      const { own, allowed } = await draftPlan(ctx, org);
      return allowed ? messageFor(ctx, org, AGENT_MESSAGE, own) : null;
    }
    const p = await profileOf(ctx, org);
    if (agent === "architect") return questionsFor(ctx, org, p);
    const last = await latestAssessment(ctx, org._id);
    return last?.note && last.inputHash === p.inputHash && last.pipelineVersion === PIPELINE_VERSION
      ? null
      : { about: p.inputHash, ask: noteAsk(factsOf(org, p)) };
  },
});

async function warn(ctx: MutationCtx, runId: Id<"researchRuns">, warnings: string[]) {
  const run = await ctx.db.get(runId);
  if (run && warnings.length)
    await ctx.db.patch(runId, {
      warnings: [...new Set([...run.warnings, ...warnings])].slice(-20),
    });
}

export const saveAnswer = internalMutation({
  args: { agentRunId: v.id("agentRuns"), about: v.string(), answer: text, warning: text },
  handler: async (ctx, { agentRunId, about, answer, warning }) => {
    const a = await ctx.db.get(agentRunId);
    if (a?.status !== "running") return;
    await ctx.db.patch(agentRunId, {
      ai: { about, text: answer },
      ...(warning ? { steps: addStep(a, warning) } : {}),
    });
    await warn(ctx, a.runId, warning ? [warning] : []);
  },
});

export const endAgent = internalMutation({
  args: { agentRunId: v.id("agentRuns"), warnings: v.array(v.string()), result: v.string() },
  handler: async (ctx, { agentRunId, warnings, result }) => {
    const a = await ctx.db.get(agentRunId);
    if (a?.status !== "running") return;
    await ctx.db.patch(agentRunId, {
      status: "completed",
      result,
      finishedAt: Date.now(),
      steps: addStep(a, "Finished"),
    });
    await warn(ctx, a.runId, warnings);
  },
});

/**
 * The four agents that decide from stored evidence. No network access, so each is one transaction. A
 * model's answer is checked here, and one that fails is as good as none.
 */
export const decideStep = internalMutation({
  args: { runId: v.id("researchRuns"), agent: agentName },
  handler: async (ctx, { runId, agent }): Promise<null> => {
    const b = await begin(ctx, runId, agent, true);
    if (!b) return null;
    const { org } = b;
    const { _id: id, ai, model } = b.agentRun;
    const answer: Answer | null = ai ? { ...ai, model: model ?? RESEARCH_MODEL } : null;
    const steps: string[] = [];
    const used = (ok: boolean, line: string) => {
      if (answer?.text)
        steps.push(ok ? line : "The AI's answer did not pass the checks, so it was not used");
    };
    let patch: Partial<Doc<"agentRuns">> = {};
    if (agent === "verification") {
      const before = await agentsOf(ctx, runId);
      const proposed = await proposals(ctx, b.run);
      const asked: string[] = answer ? JSON.parse(answer.about) : [];
      const looks = parseSecondLook(answer?.text ?? null, asked.length);
      const refused = new Map<string, string>();
      for (const { ref } of proposed) {
        const why = looks[asked.indexOf(ref)];
        if (why !== null) refused.set(ref, why ?? NO_LOOK);
      }
      const p = await profileOf(
        ctx,
        org,
        before.flatMap((a) => a.claims).filter((c) => !refused.has(claimRef(c))),
        // No answer is no reason to drop a claim that an earlier run confirmed.
        new Set([...refused].flatMap(([ref, why]) => (why === NO_LOOK ? [] : ref))),
      );
      await writeClaims(ctx, org, p);
      const reasons = [...refused.values()];
      if (proposed.length)
        steps.push(
          `The AI proposed ${proposed.length} more. A second look kept ${proposed.length - reasons.length}`,
        );
      for (const why of new Set(reasons))
        steps.push(`Second look refused ${reasons.filter((w) => w === why).length}: ${why}`);
      const rejected = p.claims.filter((c) => c.verdict.status === "rejected");
      const found = before.flatMap((a) => a.contacts);
      if (found.length) {
        const old = await ctx.db
          .query("contacts")
          .withIndex("by_org", (q) => q.eq("organizationId", org._id))
          .take(200);
        for (const c of old) await ctx.db.delete(c._id);
        for (const c of rankContacts(found))
          await ctx.db.insert("contacts", {
            workspaceId: org.workspaceId,
            organizationId: org._id,
            ...c,
          });
        steps.push(`Ranked ${found.length} mentions of named professionals`);
      }
      for (const r of new Set(rejected.map((c) => c.verdict.reason)))
        steps.push(
          `Rejected ${rejected.filter((c) => c.verdict.reason === r).length}: ${r ?? "failed a check"}`,
        );
      const kept = new Set(p.claims.map((c) => c.ref));
      const out = rejected.length + [...refused.keys()].filter((ref) => !kept.has(ref)).length;
      const usable = p.claims.length - rejected.length;
      patch = {
        sources: (await orgSources(ctx, org._id)).length,
        claimsExtracted: usable + out,
        claimsRejected: out,
        result: `${usable} of ${usable + out} claims may influence scoring.`,
      };
    } else if (agent === "fit") {
      const p = await profileOf(ctx, org);
      const note = answer?.about === p.inputHash ? parseNote(answer.text, factsOf(org, p)) : null;
      const fit = await writeAssessment(
        ctx,
        org,
        p,
        "research",
        answer && note ? { text: note, model: answer.model } : null,
      );
      used(note !== null, "The AI put the score into plain words");
      for (const d of p.dimensions)
        steps.push(`${DIMENSION_LABELS[d.dimension]}: ${d.score ?? "unknown"}`);
      await ctx.db.patch(runId, { fitAfter: fit.observedFit, coverageAfter: fit.coverage });
      patch = {
        result:
          fit.observedFit === null
            ? "Not enough evidence for a fit score."
            : `Observed fit ${Math.round(fit.observedFit)} with ${Math.round(fit.coverage)}% of the evidence covered.`,
      };
    } else if (agent === "architect") {
      const p = await profileOf(ctx, org);
      const { matches: n, questions } = await writeOpportunities(ctx, org, p, answer);
      steps.push(`${n} capability ${n === 1 ? "match" : "matches"} with cited evidence`);
      used(
        questions > 0,
        `The AI wrote ${questions} ${questions === 1 ? "question" : "questions"} about their own work`,
      );
      const proposal = n ? await writeProposal(ctx, org, AGENT_ACTOR) : null;
      patch = {
        result: n
          ? `${n} ${n === 1 ? "opportunity" : "opportunities"} to validate${proposal ? " and a pilot proposal" : ""}.`
          : "No opportunity is supported by the evidence.",
      };
    } else {
      const { own, open, poorFit, allowed } = await draftPlan(ctx, org);
      const draftId = allowed
        ? await writeDraft(ctx, org, {
            ...AGENT_MESSAGE,
            actor: AGENT_ACTOR,
            replace: own?._id ?? null,
            answer,
          })
        : null;
      const draft = draftId ? await ctx.db.get(draftId) : null;
      used(draft?.origin === "model", "The AI wrote the message, and it passed every check");
      const withdraw = own && !draft ? own : null;
      if (withdraw) {
        await ctx.db.patch(withdraw._id, {
          status: "rejected",
          reviewNote: "Withdrawn by the research agent: newer evidence no longer supports it.",
          updatedAt: Date.now(),
        });
        await audit(ctx, org.workspaceId, AGENT_ACTOR, "outreach.withdrawn", withdraw._id);
      }
      if (draft) {
        const urls = (await orgSources(ctx, org._id)).map((s) => s.url);
        const issues = checkDraft(draft, urls);
        if (!issues.length) await ctx.db.patch(draft._id, { status: "pending_review" });
        patch = {
          status: issues.length ? "completed" : "awaiting_review",
          result: issues.length
            ? `Drafted a message that needs editing: ${issues[0]?.message}.`
            : "Drafted the message that goes with their video. A person must approve it.",
        };
      } else
        patch = {
          result: withdraw
            ? "Withdrew its earlier draft: newer evidence no longer supports it."
            : open
              ? "Kept the existing draft."
              : org.disposition === "prospect"
                ? poorFit
                  ? `No draft: observed fit is below ${MIN_DRAFT_FIT}, so this is a poor prospect today.`
                  : "No draft: nothing in the evidence supports one."
                : `No draft: this organization is marked ${org.disposition.replaceAll("_", " ")}.`,
        };
    }
    await ctx.db.patch(id, {
      status: "completed",
      finishedAt: Date.now(),
      steps: [
        ...b.agentRun.steps,
        ...steps.map((s) => ({ at: Date.now(), text: s.slice(0, 300) })),
      ].slice(-40),
      ...patch,
    });
    return null;
  },
});

export const onComplete = internalMutation({
  args: {
    workflowId: v.string(),
    result: vResultValidator,
    context: v.object({ runId: v.id("researchRuns") }),
  },
  handler: async (ctx, { workflowId, result, context }) => {
    const run = await ctx.db.get(context.runId);
    // A cancelled run may already have been restarted under a new workflow.
    if (run?.status !== "running" || run.workflowId !== workflowId) return;
    if (result.kind !== "success") {
      await closeRun(
        ctx,
        run,
        result.kind === "failed" ? "failed" : "cancelled",
        result.kind === "failed" ? result.error.slice(0, 300) : null,
      );
      return;
    }
    await ctx.db.patch(run._id, { status: "completed", finishedAt: Date.now() });
    await ctx.db.patch(run.organizationId, { researchStatus: "completed" });
    const org = await ctx.db.get(run.organizationId);
    if (org) await advanceStage(ctx, org, "research_completed", AGENT_ACTOR);
  },
});

export type AgentSummary = ReturnType<typeof summary>;
