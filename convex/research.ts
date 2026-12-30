import type { WorkflowId } from "@convex-dev/workflow";
import { vResultValidator } from "@convex-dev/workpool";
import { v } from "convex/values";
import { rankContacts } from "../domain/contacts";
import { checkDraft } from "../domain/outreach";
import { DIMENSION_LABELS } from "../domain/scoring";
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
import { admitModelRun } from "./budget";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { demoRow, startDemoCheck } from "./lib/demos";
import { fail } from "./lib/errors";
import {
  orgSources,
  profileOf,
  saveSources,
  sizeBand,
  writeAssessment,
  writeClaims,
} from "./lib/evidence";
import { writeDraft, writeOpportunities, writeProposal } from "./lib/solutions";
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
const editors = ["admin", "analyst"] as const;

const agentsOf = (ctx: QueryCtx, runId: Id<"researchRuns">) =>
  ctx.db
    .query("agentRuns")
    .withIndex("by_run", (q) => q.eq("runId", runId))
    .take(20);

async function launch(ctx: MutationCtx, runId: Id<"researchRuns">) {
  const id = await workflow.start(
    ctx,
    internal.researchWorkflow.research,
    { runId },
    { onComplete: internal.research.onComplete, context: { runId } },
  );
  await ctx.db.patch(runId, { workflowId: id });
}

export const start = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    fresh: v.boolean(),
    mode: v.union(v.literal("rules"), v.literal("model")),
  },
  handler: async (
    ctx,
    { workspaceId, organizationId, fresh, mode },
  ): Promise<Id<"researchRuns">> => {
    const { identity } = await requireMember(ctx, workspaceId, editors);
    const org = assertOwned(await ctx.db.get(organizationId), workspaceId);
    if (org.duplicateOf) fail("CONFLICT", "This record was merged into another organization.");
    if (org.researchStatus === "running")
      fail("CONFLICT", "Research is already running for this organization.");
    if (mode === "model") await admitModelRun(ctx, workspaceId);
    const actor = identity.tokenIdentifier;
    const runId = await ctx.db.insert("researchRuns", {
      workspaceId,
      organizationId,
      status: "running",
      fresh,
      mode,
      workflowId: null,
      warnings: [],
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
    await launch(ctx, runId);
    if (fresh && org.openalexId) {
      const read = await demoRow(ctx, organizationId);
      if (!read?.running && (read?.readAt ?? 0) < Date.now() - DEMOS_FRESH_MS)
        await startDemoCheck(ctx, org);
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
    await launch(ctx, runId);
    await audit(ctx, workspaceId, identity.tokenIdentifier, "research.retried", runId);
  },
});

const summary = ({ contacts: _c, claims: _cl, ...a }: Doc<"agentRuns">) => a;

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
  extracted: boolean;
  org: { name: string; openalexId: string | null; domain: string | null };
};

async function begin(
  ctx: MutationCtx,
  runId: Id<"researchRuns">,
  agent: Doc<"agentRuns">["agent"],
) {
  const run = await ctx.db.get(runId);
  if (run?.status !== "running") return null;
  const a = (await agentsOf(ctx, runId)).find((x) => x.agent === agent);
  if (!a || a.status === "completed" || a.status === "awaiting_review") return null;
  const org = await ctx.db.get(run.organizationId);
  if (!org) return null;
  await ctx.db.patch(a._id, {
    status: "running",
    attempts: a.attempts + 1,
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
    return {
      agentRunId: b.agentRun._id,
      fresh: b.run.fresh,
      mode: b.run.mode,
      extracted: b.agentRun.model !== null,
      org: { name: b.org.name, openalexId: b.org.openalexId, domain: b.org.domain },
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

export const modelSources = internalQuery({
  args: { runId: v.id("researchRuns") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run) return [];
    return (await orgSources(ctx, run.organizationId))
      .filter((s) => s.sourceType === "publication" || s.sourceType === "website")
      .map(
        ({ _id, _creationTime, workspaceId: _w, organizationId: _o, key, retrievedAt, ...s }) => s,
      );
  },
});

export const saveModelClaims = internalMutation({
  args: {
    agentRunId: v.id("agentRuns"),
    claims: v.array(extractedClaim),
    rejected: v.number(),
  },
  handler: async (ctx, { agentRunId, claims, rejected }) => {
    const a = await ctx.db.get(agentRunId);
    if (a?.status === "running")
      await ctx.db.patch(agentRunId, {
        claims,
        claimsExtracted: claims.length + rejected,
        claimsRejected: rejected,
      });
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
    const run = await ctx.db.get(a.runId);
    if (run && warnings.length)
      await ctx.db.patch(run._id, { warnings: [...run.warnings, ...warnings].slice(-20) });
  },
});

/** The four agents that decide from stored evidence. No network access, so each is one transaction. */
export const decideStep = internalMutation({
  args: { runId: v.id("researchRuns"), agent: agentName },
  handler: async (ctx, { runId, agent }): Promise<null> => {
    const b = await begin(ctx, runId, agent);
    if (!b) return null;
    const { org } = b;
    const id = b.agentRun._id;
    const steps: string[] = [];
    let patch: Partial<Doc<"agentRuns">> = {};
    if (agent === "verification") {
      const before = await agentsOf(ctx, runId);
      const p = await profileOf(
        ctx,
        org,
        before.flatMap((a) => a.claims),
      );
      await writeClaims(ctx, org, p);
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
      patch = {
        sources: (await orgSources(ctx, org._id)).length,
        claimsExtracted: p.claims.length,
        claimsRejected: rejected.length,
        result: `${p.claims.length - rejected.length} of ${p.claims.length} claims may influence scoring.`,
      };
    } else if (agent === "fit") {
      const p = await profileOf(ctx, org);
      const fit = await writeAssessment(ctx, org, p, "research");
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
      const n = await writeOpportunities(ctx, org, await profileOf(ctx, org));
      steps.push(`${n} capability ${n === 1 ? "match" : "matches"} with cited evidence`);
      const proposal = n ? await writeProposal(ctx, org, AGENT_ACTOR) : null;
      patch = {
        result: n
          ? `${n} ${n === 1 ? "opportunity" : "opportunities"} to validate${proposal ? " and a pilot proposal" : ""}.`
          : "No opportunity is supported by the evidence.",
      };
    } else {
      const drafts = await ctx.db
        .query("outreachDrafts")
        .withIndex("by_org", (q) => q.eq("organizationId", org._id))
        .take(200);
      // A weak match is still shown in the directory, but nobody should be asked to write to it.
      const poorFit = org.observedFit === null || org.observedFit < MIN_DRAFT_FIT;
      const live = drafts.filter((d) => d.status !== "rejected");
      // Only the agent's own untouched, undecided draft may be rewritten from newer evidence.
      const own = live.find(
        (d) =>
          d.createdBy === AGENT_ACTOR &&
          d.origin === "rules" &&
          (d.status === "draft" || d.status === "pending_review"),
      );
      const open = live.length > 0 && !own;
      const draftId =
        open || org.disposition !== "prospect" || poorFit
          ? null
          : await writeDraft(ctx, org, {
              kind: "pilot_invitation",
              recipient: null,
              capabilityKey: null,
              actor: AGENT_ACTOR,
              replace: own?._id ?? null,
            });
      const draft = draftId ? await ctx.db.get(draftId) : null;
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
      steps: steps.map((s) => ({ at: Date.now(), text: s.slice(0, 300) })),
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
