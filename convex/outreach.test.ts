/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  asUser,
  newTest,
  okBytes,
  runImport,
  seedMember,
  seedWorkspace,
  type T,
} from "../tests/convexSupport";
import { fixtureBytes } from "../tests/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const GOOD = {
  subject: "A question about quality reporting workflows",
  body: "Hello [Recipient name], I read that your ACO is preparing for two-sided risk and focused on care management for high-risk patients. Teams in that position often find care-gap coordination across practices hard. I may be wrong about your situation, so I would value ten minutes to learn how your team handles this today. Best, [Sender name], [Your company]",
  discoveryQuestions: [
    "How are care gaps tracked across practices today?",
    "Who owns quality reporting preparation each year?",
  ],
};
let t: T;
let workspaceId: Id<"workspaces">;
let orgId: Id<"organizations">;
let runId: Id<"researchRuns">;
let reply: () => Response;
let calls = 0;
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const message = (text: string) => ({
  id: "m",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  stop_reason: "end_turn",
  content: [{ type: "text", text }],
  usage: { input_tokens: 1500, output_tokens: 400 },
});

const result = (statement: string, orgName = "Org") => ({
  summary: "s",
  findings: [
    {
      id: "f1",
      kind: "fact",
      topic: "need",
      signal: null,
      statement,
      evidenceDate: "2026-09",
      confidence: "high",
      sources: [
        {
          url: "https://example.org/a",
          title: orgName,
          retrievedAt: "2026-12-10T00:00:00.000Z",
          excerpt: `${orgName} describes this publicly.`,
        },
      ],
    },
  ],
  opportunities: [
    {
      id: "o1",
      title: "Care gap workflow",
      basis: "hypothesis",
      rationale: "Ask about it.",
      findingIds: [],
      discoveryQuestion: "How do you close gaps today?",
    },
  ],
  unknowns: [],
  rejected: { count: 0, reasons: [] },
});

beforeEach(async () => {
  vi.useFakeTimers();
  process.env.ANTHROPIC_API_KEY = "test-key-for-mocked-provider";
  calls = 0;
  let served: Uint8Array = new Uint8Array();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      if (String(input).includes("api.anthropic.com")) {
        calls++;
        return reply();
      }
      return okBytes(served);
    }),
  );
  t = newTest();
  workspaceId = await seedWorkspace(t);
  await seedMember(t, workspaceId, "admin1", ["admin", "analyst", "reviewer"]);
  await seedMember(t, workspaceId, "analyst1", ["analyst"]);
  await seedMember(t, workspaceId, "reviewer1", ["reviewer"]);
  served = fixtureBytes();
  await runImport(t, workspaceId, served);
  orgId = (await t.run((ctx) => ctx.db.query("organizations").first()))?._id as Id<"organizations">;
  await t.run(async (ctx) => {
    await ctx.db.insert("aiBudget", {
      workspaceId,
      limitMicros: 5_000_000,
      spentMicros: 0,
      reservedMicros: 0,
      realRunsStarted: 1,
      realRunsLimit: 3,
      updatedAt: 0,
    });
  });
  runId = await insertRun("Mocked need fact stated by the cited public source.");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.ANTHROPIC_API_KEY;
});

/** A completed run whose one finding is eligible evidence: names the ACO and has a verified excerpt. */
const insertRun = async (statement: string, verified = true) => {
  const name = (await t.run((ctx) => ctx.db.get(orgId)))?.name ?? "Org";
  return t.run(async (ctx) => {
    const id = await ctx.db.insert("researchRuns", {
      workspaceId,
      organizationId: orgId,
      externalId: "A0",
      status: "completed",
      mode: "live",
      model: "claude-sonnet-5-5",
      createdBy: "x",
      reservedMicros: 0,
      costMicros: 0,
      startedAt: Date.now(),
      completedAt: Date.now() + 1,
      result: result(statement, name),
    });
    if (verified)
      await ctx.db.insert("evidenceChecks", {
        workspaceId,
        runId: id,
        findingId: "f1",
        url: "https://example.org/a",
        outcome: "verified",
        method: "run_time",
        checkedAt: Date.now(),
      });
    return id;
  });
};
const view = (who = "admin1") =>
  asUser(t, who).query(api.outreach.getForOrganization, { workspaceId, organizationId: orgId });
async function draft(text: string) {
  reply = () => json(message(text));
  const r = await asUser(t, "analyst1").mutation(api.outreach.requestDraft, {
    workspaceId,
    organizationId: orgId,
  });
  for (let i = 0; i < 30; i++) {
    await t.finishInProgressScheduledFunctions();
    await vi.advanceTimersByTimeAsync(1000);
  }
  return r;
}
const budget = () => t.run((ctx) => ctx.db.query("aiBudget").unique());

describe("outreach drafts, approval and staleness", () => {
  it("writes a validated draft from verified facts, charges actual usage, and releases the reservation", async () => {
    expect(await draft(JSON.stringify(GOOD))).toEqual({ ok: true });
    const v = await view();
    expect(v.draft).toMatchObject({ version: 1, source: "model" });
    expect(v.draft?.content.body).toContain("[Recipient name]");
    expect(await budget()).toMatchObject({ reservedMicros: 0, spentMicros: 1500 * 2 + 400 * 10 });
    expect(v.briefMarkdown).toContain("never sent by this tool");
  });
  it("offers generation when eligible evidence exists", async () => {
    expect((await view()).canGenerate).toBe(true);
  });
  it("refuses generation when no finding is eligible evidence: no reservation, no usage event, no provider call", async () => {
    await t.run((ctx) => ctx.db.delete(runId));
    runId = await insertRun("Mocked need fact stated by the cited public source.", false);
    expect((await view()).canGenerate).toBe(false);
    reply = () => json(message(JSON.stringify(GOOD)));
    const r = await asUser(t, "analyst1").mutation(api.outreach.requestDraft, {
      workspaceId,
      organizationId: orgId,
    });
    expect(r).toEqual({
      ok: false,
      reason: "Verified supporting evidence is required before generating outreach.",
    });
    for (let i = 0; i < 5; i++) {
      await t.finishInProgressScheduledFunctions();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(calls).toBe(0);
    expect((await view()).draft).toBeNull();
    expect(await budget()).toMatchObject({ reservedMicros: 0, spentMicros: 0 });
    expect(await t.run((ctx) => ctx.db.query("aiUsageEvents").collect())).toEqual([]);
  });
  it("rejects an invalid draft but still charges the call; nothing is stored", async () => {
    await draft(JSON.stringify({ ...GOOD, body: `${GOOD.body} I work with Beacon.` }));
    expect((await view()).draft).toBeNull();
    expect((await budget())?.spentMicros).toBeGreaterThan(0);
  });
  it("refuses without research or when the budget cannot cover it, before any provider call", async () => {
    await t.run((ctx) => ctx.db.delete(runId));
    reply = () => json(message("{}"));
    const noResearch = await asUser(t, "analyst1").mutation(api.outreach.requestDraft, {
      workspaceId,
      organizationId: orgId,
    });
    expect(noResearch).toMatchObject({ ok: false });
    runId = await insertRun("Mocked need fact stated by the cited public source.");
    const b = await budget();
    await t.run((ctx) => ctx.db.patch(b?._id as Id<"aiBudget">, { spentMicros: 4_999_000 }));
    expect(
      await asUser(t, "analyst1").mutation(api.outreach.requestDraft, {
        workspaceId,
        organizationId: orgId,
      }),
    ).toMatchObject({ ok: false });
    expect(calls).toBe(0);
  });
  it("approval snapshots the brief and goes stale when content or evidence changes", async () => {
    await draft(JSON.stringify(GOOD));
    const v1 = await view();
    const id = v1.draft?.id as Id<"outreachDrafts">;
    await asUser(t, "reviewer1").mutation(api.outreach.approve, {
      workspaceId,
      organizationId: orgId,
      expectedDraftId: id,
    });
    const approved = await view();
    expect(approved.approval.state).toBe("approved");
    expect(approved.approvedBriefMarkdown).toContain("Discovery brief");
    // Human edit -> new content hash -> stale.
    const edited = await asUser(t, "analyst1").mutation(api.outreach.saveEdit, {
      workspaceId,
      organizationId: orgId,
      content: { ...GOOD, subject: "A different subject line" },
    });
    expect(edited).toEqual({ ok: true });
    expect(await view()).toMatchObject({
      approval: { state: "stale", reasons: ["content_changed"] },
    });
    // The earlier snapshot is unchanged (immutable).
    const snaps = await t.run((ctx) => ctx.db.query("approvals").collect());
    expect(snaps).toHaveLength(1);
    expect(snaps[0]?.briefMarkdown).toBe(approved.approvedBriefMarkdown);
    // Re-approve, then new research evidence -> evidence fingerprint changes -> stale.
    const latest = (await view()).draft?.id as Id<"outreachDrafts">;
    await asUser(t, "reviewer1").mutation(api.outreach.approve, {
      workspaceId,
      organizationId: orgId,
      expectedDraftId: latest,
    });
    expect((await view()).approval.state).toBe("approved");
    await insertRun("A newer verified fact changes the evidence behind this prospect.");
    expect(await view()).toMatchObject({
      approval: { state: "stale", reasons: ["evidence_changed"] },
    });
  });
  it("refuses to approve a draft written against older or unrecorded evidence until a reviewed version is saved", async () => {
    await draft(JSON.stringify(GOOD));
    expect((await view()).draft?.basis).toBe("current");
    // New evidence arrives after the draft was written: the draft is outdated, approval is refused.
    await insertRun("A newer verified fact changes the evidence behind this prospect.");
    const outdated = await view();
    expect(outdated.draft?.basis).toBe("outdated");
    const id = outdated.draft?.id as Id<"outreachDrafts">;
    await expect(
      asUser(t, "reviewer1").mutation(api.outreach.approve, {
        workspaceId,
        organizationId: orgId,
        expectedDraftId: id,
      }),
    ).rejects.toThrow(/reviewed version/);
    // A draft with no recorded basis (older data) is treated the same way; the version is preserved.
    await t.run((ctx) =>
      ctx.db.patch(id, { evidenceFingerprint: undefined, policyVersion: undefined }),
    );
    expect((await view()).draft?.basis).toBe("unrecorded");
    // Saving a reviewed version records the current basis and makes approval possible.
    expect(
      await asUser(t, "analyst1").mutation(api.outreach.saveEdit, {
        workspaceId,
        organizationId: orgId,
        content: { ...GOOD, subject: "Reviewed subject line" },
      }),
    ).toEqual({ ok: true });
    const reviewed = await view();
    expect(reviewed.draft?.basis).toBe("current");
    expect(reviewed.history).toHaveLength(2);
    await asUser(t, "reviewer1").mutation(api.outreach.approve, {
      workspaceId,
      organizationId: orgId,
      expectedDraftId: reviewed.draft?.id as Id<"outreachDrafts">,
    });
    expect((await view()).approval.state).toBe("approved");
  });
  it("rejects invalid human edits, stale approvals of an old version, and unauthorized roles", async () => {
    await draft(JSON.stringify(GOOD));
    const bad = await asUser(t, "analyst1").mutation(api.outreach.saveEdit, {
      workspaceId,
      organizationId: orgId,
      content: { ...GOOD, body: `${GOOD.body} https://example.org` },
    });
    expect(bad).toEqual({ ok: false, reason: "url_in_draft" });
    const old = (await view()).draft?.id as Id<"outreachDrafts">;
    await asUser(t, "analyst1").mutation(api.outreach.saveEdit, {
      workspaceId,
      organizationId: orgId,
      content: { ...GOOD, subject: "Second version subject" },
    });
    await expect(
      asUser(t, "reviewer1").mutation(api.outreach.approve, {
        workspaceId,
        organizationId: orgId,
        expectedDraftId: old,
      }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
    await expect(
      asUser(t, "analyst1").mutation(api.outreach.approve, {
        workspaceId,
        organizationId: orgId,
        expectedDraftId: old,
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(
      asUser(t, "reviewer1").mutation(api.outreach.saveEdit, {
        workspaceId,
        organizationId: orgId,
        content: GOOD,
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(
      asUser(t, "stranger").query(api.outreach.getForOrganization, {
        workspaceId,
        organizationId: orgId,
      }),
    ).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
  });
  it("revocation clears approval without deleting the snapshot", async () => {
    await draft(JSON.stringify(GOOD));
    const id = (await view()).draft?.id as Id<"outreachDrafts">;
    await asUser(t, "reviewer1").mutation(api.outreach.approve, {
      workspaceId,
      organizationId: orgId,
      expectedDraftId: id,
    });
    await asUser(t, "reviewer1").mutation(api.outreach.revoke, {
      workspaceId,
      organizationId: orgId,
    });
    expect((await view()).approval.state).toBe("none");
    expect(await t.run((ctx) => ctx.db.query("approvals").collect())).toHaveLength(1);
  });
});
