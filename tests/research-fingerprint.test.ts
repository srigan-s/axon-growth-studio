import { describe, expect, it } from "vitest";
import { approvalState, dimensionKeyOf, fingerprintKey } from "../domain/outreach/types";
import { DEFAULT_POLICY_KEY, DEFAULT_SETTINGS } from "../domain/qualification/config";
import { scoreOrganization } from "../domain/qualification/score";
import type { QualificationInput } from "../domain/qualification/types";
import { checkKey, makeAssessor } from "../domain/research/assess";
import { evidenceFrom } from "../domain/research/evidence";
import type { EvidenceNature, Finding, ResearchResult } from "../domain/research/types";

const RUN = "2026-12-21T12:00:00.000Z";
const SUBJECT = {
  externalId: "A9999",
  name: "Meridian Health Collaborative ACO",
  participantNames: [] as string[],
};
const INPUT: Omit<QualificationInput, "research"> = {
  externalId: "A9999",
  roster: {
    status: "active",
    track: "enhanced",
    aip: null,
    pss: null,
    advPay: null,
    aim: null,
    pcFlex: null,
  },
  py2024: null,
  participantCount: null,
  asOf: "2026-12-21",
};

const burden = (id: string, nature: EvidenceNature | undefined, named = true): Finding => ({
  id,
  kind: "fact",
  topic: "need",
  signal: "quality_performance_pressure",
  ...(nature !== undefined ? { evidenceNature: nature } : {}),
  statement: "Meridian Health Collaborative ACO reported a result on a quality measure.",
  evidenceDate: "2026-06",
  confidence: "medium",
  sources: [
    {
      url: `https://aco.example.test/${id}`,
      title: "A title",
      retrievedAt: RUN,
      excerpt: named
        ? "Meridian Health Collaborative ACO: an excerpt that was found"
        : "an excerpt that was found",
    },
  ],
});

/** The fingerprint exactly as convex/lib/orgContext.ts builds it from the current derived state. */
function current(findings: Finding[]) {
  const result: ResearchResult = {
    summary: "",
    findings,
    opportunities: [],
    unknowns: [],
    rejected: { count: 0, reasons: [] },
  };
  const checks = new Map(
    findings.map((f) => [checkKey(f.id, f.sources[0]?.url ?? ""), "verified" as const]),
  );
  const evidence = evidenceFrom("run1", RUN, result, makeAssessor(SUBJECT, checks));
  const q = scoreOrganization(
    { ...INPUT, research: evidence },
    { revision: 1, settings: DEFAULT_SETTINGS, policyKey: "t" },
  );
  return {
    q,
    fingerprint: fingerprintKey({
      researchRunId: "run1",
      policyVersion: q.policyVersion,
      numerator: q.numerator,
      coverage: q.coverage,
      dimensions: dimensionKeyOf(q.dimensions),
      eligibleKey: evidence.eligibleKey,
    }),
  };
}
const approvedOn = (fingerprint: string) => ({
  id: "ap1",
  contentHash: "h",
  fingerprint,
  approvedAt: 1,
  approvedBy: "u",
  revoked: false,
});
const stateFor = (approvedFp: string, nowFp: string) =>
  approvalState(approvedOn(approvedFp), { contentHash: "h", fingerprint: nowFp });

describe("changed scoring behavior invalidates outdated approvals through the fingerprint", () => {
  it("an approval granted on a Strong need goes stale when the safeguard demotes that need", () => {
    const before = current([burden("f1", undefined)]); // as scored before the label existed
    const after = current([burden("f1", "reported_measure")]);
    expect(before.q.dimensions.find((d) => d.key === "need")?.status).toBe("strong");
    expect(after.q.dimensions.find((d) => d.key === "need")?.status).toBeNull();
    expect(after.fingerprint).not.toBe(before.fingerprint);
    expect(stateFor(before.fingerprint, after.fingerprint)).toMatchObject({
      state: "stale",
      reasons: ["evidence_changed"],
    });
  });

  it("an approval stays valid when the recalculation gives the same outcome", () => {
    const before = current([burden("f1", undefined)]);
    const same = current([burden("f1", "documented_need")]);
    expect(same.fingerprint).toBe(before.fingerprint);
    expect(stateFor(before.fingerprint, same.fingerprint).state).toBe("approved");
  });

  it("demoting one of two supporting facts leaves the score, and so the approval, unchanged", () => {
    const both = current([burden("f1", "documented_need"), burden("f2", "documented_need")]);
    const oneDemoted = current([burden("f1", "documented_need"), burden("f2", "reported_measure")]);
    expect(oneDemoted.q.numerator).toBe(both.q.numerator);
    expect(oneDemoted.fingerprint).toBe(both.fingerprint);
  });

  it("an attribution correction that removes an eligible fact changes the eligible key and stales approvals", () => {
    // Previously this fact was direct (ACO named only by the statement); now the source must name it.
    const named = current([burden("f1", "documented_need")]);
    const unnamed = current([burden("f1", "documented_need", false)]);
    expect(unnamed.fingerprint).not.toBe(named.fingerprint);
    expect(stateFor(named.fingerprint, unnamed.fingerprint)).toMatchObject({ state: "stale" });
  });
});

describe("per-dimension changes cannot hide behind identical aggregates", () => {
  const fact = (id: string, over: Partial<Finding>): Finding => ({
    ...burden(id, "documented_need"),
    ...over,
  });
  // Same run, same eligible fact ids, so the same eligibleKey. Default weights: need 25, readiness 15,
  // timing 10, so Need Moderate (25 x 50) and Readiness + Timing Moderate (15 x 50 + 10 x 50) both give
  // numerator 1250 and coverage +25.
  const needOnly = [
    fact("f1", { topic: "need", signal: "risk_or_contract_change" }),
    fact("f2", { topic: "context", signal: null }),
  ];
  const readinessAndTiming = [
    fact("f1", { topic: "readiness", signal: "new_initiative" }),
    fact("f2", { topic: "timing", signal: "leadership_change" }),
  ];

  it("the aggregates alone are identical for two different qualification outcomes", () => {
    const a = current(needOnly).q;
    const b = current(readinessAndTiming).q;
    expect(a.dimensions.map((d) => d.status)).not.toEqual(b.dimensions.map((d) => d.status));
    expect(b.numerator).toBe(a.numerator);
    expect(b.coverage).toBe(a.coverage);
  });

  it("the fingerprint still differs, so an approval on one outcome is stale on the other", () => {
    const a = current(needOnly);
    const b = current(readinessAndTiming);
    expect(b.fingerprint).not.toBe(a.fingerprint);
    expect(stateFor(a.fingerprint, b.fingerprint)).toMatchObject({ state: "stale" });
  });
});

describe("the mapping version is part of the policy version", () => {
  it("an approval recorded under the previous signals-v3 default key is stale under signals-v4", () => {
    const base = {
      researchRunId: "run1",
      numerator: 4000,
      coverage: 50,
      dimensions: "need:u",
      eligibleKey: "f1",
    };
    const old = fingerprintKey({ ...base, policyVersion: "8c24f6944e53" });
    const now = fingerprintKey({ ...base, policyVersion: DEFAULT_POLICY_KEY });
    expect(DEFAULT_POLICY_KEY).not.toBe("8c24f6944e53");
    expect(stateFor(old, now)).toMatchObject({ state: "stale", reasons: ["evidence_changed"] });
  });
});
