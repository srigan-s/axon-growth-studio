import { v } from "convex/values";
import { query } from "./_generated/server";
import { allOrgs } from "./ingest";
import { requireMember } from "./lib/auth";
import { CUSTOMER } from "./lib/links";

export const overview = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const orgs = (await allOrgs(ctx, workspaceId)).filter((o) => !o.duplicateOf);
    const count = (f: (o: (typeof orgs)[number]) => boolean) => orgs.filter(f).length;
    const tally = (pick: (o: (typeof orgs)[number]) => string) => {
      const m = new Map<string, number>();
      for (const o of orgs) m.set(pick(o), (m.get(pick(o)) ?? 0) + 1);
      return [...m].map(([key, n]) => ({ key, count: n })).sort((a, b) => b.count - a.count);
    };
    const all = <T extends "proposals" | "outreachDrafts" | "opportunities">(table: T) =>
      ctx.db
        .query(table)
        .withIndex("by_workspace", (q) =>
          // biome-ignore lint/suspicious/noExplicitAny: every listed table has this index
          (q as any).eq("workspaceId", workspaceId),
        )
        .take(1000);
    const proposals = await all("proposals");
    const drafts = await ctx.db
      .query("outreachDrafts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(1000);
    const runs = await ctx.db
      .query("researchRuns")
      .withIndex("by_workspace_started", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(500);
    const duplicates = await ctx.db
      .query("mergeCandidates")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", workspaceId).eq("status", "open"),
      )
      .take(100);
    const waiting = await ctx.db
      .query("pageQuestions")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", workspaceId).eq("status", "waiting"),
      )
      .take(100);
    const today = new Date().toISOString().slice(0, 10);
    const brief = (o: (typeof orgs)[number]) => ({
      id: o._id,
      name: o.name,
      orgType: o.orgType,
      observedFit: o.observedFit,
      coverage: o.coverage,
      stage: o.stage,
      nextAction: o.nextAction,
      followUpDate: o.followUpDate,
    });
    return {
      organizations: orgs.length,
      sources: orgs.reduce((n, o) => n + o.sourceCount, 0),
      prospects: count((o) => o.disposition === "prospect"),
      shortlisted: count((o) => o.shortlisted),
      researched: count((o) => o.researchStatus === "completed"),
      opportunities: (await all("opportunities")).length,
      proposals: new Set(proposals.map((p) => p.organizationId)).size,
      pendingReview: drafts.filter((d) => d.status === "pending_review").length,
      approved: drafts.filter((d) => d.status === "approved" || d.status === "exported").length,
      exported: drafts.filter((d) => d.status === "exported").length,
      running: runs.filter((r) => r.status === "running").length,
      failed: runs.filter((r) => r.status === "failed").length,
      costMicros: runs.reduce((n, r) => n + r.costMicros, 0),
      types: tally((o) => o.orgType),
      stages: tally((o) => o.stage),
      top: orgs
        .filter((o) => o.disposition === "prospect" && o.rankingScore !== null)
        .sort((a, b) => (b.rankingScore ?? 0) - (a.rankingScore ?? 0))
        .slice(0, 8)
        .map(brief),
      duplicates: duplicates.length,
      /** Organizations with a question that only a person can answer, longest wait first. */
      waiting: [...new Set(waiting.map((q) => q.organizationId))].flatMap((id) => {
        const org = orgs.find((o) => o._id === id);
        const n = waiting.filter((q) => q.organizationId === id).length;
        return org ? [{ id, name: org.name, questions: n }] : [];
      }),
      due: orgs
        .filter((o) => o.followUpDate && o.followUpDate <= today)
        .sort((a, b) => (a.followUpDate ?? "").localeCompare(b.followUpDate ?? ""))
        .slice(0, 8)
        .map(brief),
    };
  },
});

export const activity = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const { identity } = await requireMember(ctx, workspaceId);
    const events = await ctx.db
      .query("auditEvents")
      .withIndex("by_workspace_at", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(150);
    const orgs = new Map(
      (await allOrgs(ctx, workspaceId)).map((o) => [o._id as string, o.name] as const),
    );
    return events.map((e) => ({
      _id: e._id,
      action: e.action,
      details: e.details ?? null,
      at: e.at,
      target: orgs.get(e.resource) ?? null,
      actor: e.actor.startsWith("system:")
        ? "System"
        : e.actor === CUSTOMER
          ? "The customer"
          : e.actor === identity.tokenIdentifier
            ? "You"
            : "Team member",
    }));
  },
});
