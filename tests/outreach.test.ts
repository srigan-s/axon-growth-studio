import { describe, expect, it } from "vitest";
import { assembleBrief } from "../domain/outreach/brief";
import { approvalState } from "../domain/outreach/types";
import { validateOutreach } from "../domain/outreach/validate";
import { scoreOrganization } from "../domain/qualification/score";
import type { ResearchResult } from "../domain/research/types";
import { present } from "../domain/values";

const email = ["person", "example.test"].join("@");
const good = {
  subject: "A question about quality reporting workflows",
  body: "Hello [Recipient name], I read that your ACO is preparing for two-sided risk in 2026 and is focused on care management for high-risk patients. Teams in that position often tell us that closing care gaps across many practices is hard to coordinate. I may be wrong about your situation, so I would value ten minutes to learn how your team handles this today and whether a conversation would be useful. Best, [Sender name], [Your company]",
  discoveryQuestions: [
    "How are care gaps tracked across participating practices today?",
    "Who owns quality reporting preparation each year?",
  ],
};
const facts = "BSWQA saved $104.5M while sustaining quality; preparing for two-sided risk.";

describe("outreach validation", () => {
  it("accepts a grounded, placeholder-based draft", () => {
    expect(validateOutreach(good, facts).ok).toBe(true);
  });
  it.each([
    ["contact data", { ...good, body: `${good.body} Reach me at ${email}.` }, "contact_data"],
    ["urls", { ...good, body: `${good.body} See https://example.org/x` }, "url_in_draft"],
    ["affiliation", { ...good, body: `${good.body} I work with Beacon.` }, "affiliation_claim"],
    [
      "confirmed problem",
      { ...good, body: `${good.body} We know you are struggling.` },
      "confirmed_problem_language",
    ],
    [
      "invented figure",
      { ...good, body: `${good.body} Your $9.9M budget matters.` },
      "unsupported_dollar_figure",
    ],
    [
      "too few questions",
      { ...good, discoveryQuestions: ["How are care gaps tracked today?"] },
      "question_count",
    ],
  ])("rejects %s", (_n, draft, reason) => {
    expect(validateOutreach(draft, facts)).toEqual({ ok: false, reason });
  });
  it("allows a dollar figure that a verified fact contains", () => {
    expect(
      validateOutreach({ ...good, body: `${good.body} Saving $104.5M is notable.` }, facts).ok,
    ).toBe(true);
  });
});

describe("approval staleness", () => {
  const latest = {
    id: "a1",
    contentHash: "h1",
    fingerprint: "f1",
    approvedAt: 1,
    approvedBy: "u",
    revoked: false,
  };
  it("is none without an approval or after revocation", () => {
    expect(approvalState(null, { contentHash: "h1", fingerprint: "f1" })).toEqual({
      state: "none",
    });
    expect(
      approvalState({ ...latest, revoked: true }, { contentHash: "h1", fingerprint: "f1" }),
    ).toEqual({ state: "none" });
  });
  it("is approved only while both content and evidence are unchanged", () => {
    expect(approvalState(latest, { contentHash: "h1", fingerprint: "f1" }).state).toBe("approved");
  });
  it("goes stale when content or evidence changes, and says why", () => {
    expect(approvalState(latest, { contentHash: "h2", fingerprint: "f1" })).toMatchObject({
      state: "stale",
      reasons: ["content_changed"],
    });
    expect(approvalState(latest, { contentHash: "h1", fingerprint: "f2" })).toMatchObject({
      state: "stale",
      reasons: ["evidence_changed"],
    });
    expect(approvalState(latest, { contentHash: "h2", fingerprint: "f2" })).toMatchObject({
      reasons: ["content_changed", "evidence_changed"],
    });
  });
});

describe("discovery brief assembly", () => {
  const q = scoreOrganization({
    externalId: "A9001",
    roster: {
      status: "active",
      track: "enhanced",
      aip: false,
      pss: false,
      advPay: false,
      aim: false,
      pcFlex: false,
    },
    py2024: new Map([["N_AB", present(20_000)]]),
    participantCount: 4,
    research: null,
    asOf: "2026-06-15",
  });
  const result: ResearchResult = {
    summary: "s",
    findings: [
      {
        id: "f1",
        kind: "fact",
        topic: "need",
        signal: null,
        statement: "A sourced statement.",
        evidenceDate: "2026-09",
        confidence: "high",
        sources: [{ url: "https://example.org/a", title: "a", retrievedAt: "x", excerpt: "" }],
      },
      {
        id: "f2",
        kind: "hypothesis",
        topic: "need",
        signal: null,
        statement: "An unsourced idea.",
        evidenceDate: null,
        confidence: "low",
        sources: [],
      },
    ],
    opportunities: [
      {
        id: "o1",
        title: "Care gap workflow",
        basis: "hypothesis",
        rationale: "Because of f1.",
        findingIds: [],
        discoveryQuestion: "How do you close gaps today?",
      },
    ],
    unknowns: [{ topic: "readiness", note: "No informatics owner found." }],
    rejected: { count: 0, reasons: [] },
  };
  const input = {
    org: { name: "Example ACO", externalId: "A9001", states: ["TX"], track: "enhanced" },
    qualification: q,
    research: { runId: "r1", model: "m", completedAt: "2026-12-10T00:00:00.000Z", result },
    content: good,
    generatedAt: "2026-12-10T00:00:00.000Z",
  };
  it("labels facts, hypotheses and unknowns separately and never lists a hypothesis as a fact", () => {
    const md = assembleBrief(input);
    const factsSection = md.split("## Supporting evidence")[1]?.split("## ")[0] ?? "";
    expect(factsSection).toContain("A sourced statement. — https://example.org/a (2026-09)");
    expect(factsSection).not.toContain("An unsourced idea");
    expect(md).toContain("discovery hypothesis");
    expect(md).toContain("No informatics owner found.");
    expect(md).toContain("never sent by this tool");
    expect(md).toContain("not affiliated");
  });
  it("is deterministic and honest when there is no research", () => {
    expect(assembleBrief(input)).toBe(assembleBrief(input));
    const md = assembleBrief({ ...input, research: null, content: null });
    expect(md).toContain("No source-backed facts are available yet");
    expect(md).toContain("No draft yet");
  });
});
