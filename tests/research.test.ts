import { describe, expect, it } from "vitest";
import { scoreOrganization } from "../domain/qualification/score";
import type { QualificationInput } from "../domain/qualification/types";
import {
  canReserve,
  costMicros,
  emptyUsage,
  HARD_BUDGET_LIMIT_MICROS,
  OUTREACH_RESERVE_MICROS,
  RESEARCH_RESERVE_MICROS,
} from "../domain/research/budget";
import { type Assessor, evidenceFrom } from "../domain/research/evidence";
import type { ResearchEvidence } from "../domain/research/types";
import { validateResearchOutput } from "../domain/research/validate";
import type { Cell } from "../domain/values";
import { present } from "../domain/values";

const eligibleAll: Assessor = () => ({
  attribution: { attribution: "direct", basis: "test" },
  verification: { outcome: "verified", url: null },
});
const NOW = "2026-12-10T03:00:00.000Z";
const URL_A = "https://www.example.org/news/leadership";
const URL_B = "https://other.sample.net/report";
const seen = new Set([URL_A, URL_B]);
const ctx = { seenUrls: seen, retrievedAt: NOW };
// Built at runtime: the repository policy scan forbids literal contact data in tracked files.
const email = ["press", "example.test"].join("@");
const phone = ["555", "010", "0100"].join("-");
const finding = (over: Record<string, unknown> = {}) => ({
  kind: "fact",
  topic: "need",
  // The prompt now requires the model to label what the source documents (see evidenceNature).
  evidenceNature: "documented_need",
  statement: "The organization reports difficulty coordinating quality reporting across practices.",
  evidenceDate: "2026-09",
  confidence: "high",
  sources: [{ url: URL_A, title: "News", excerpt: "quoted passage" }],
  ...over,
});
const run = (findings: unknown[], extra: Record<string, unknown> = {}) => {
  const r = validateResearchOutput(
    { summary: "s", findings, opportunities: [], unknowns: [], ...extra },
    ctx,
  );
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};

describe("research output validation (untrusted model output)", () => {
  it("accepts a sourced fact and stamps retrievedAt itself", () => {
    const v = run([finding()]);
    expect(v.findings).toHaveLength(1);
    expect(v.findings[0]?.sources[0]?.retrievedAt).toBe(NOW);
    expect(v.findings[0]?.id).toBe("f1");
  });
  it("rejects a source URL the tools never returned (fabricated provenance)", () => {
    const v = run([
      finding({ sources: [{ url: "https://invented.example.org/x", title: "x", excerpt: "" }] }),
    ]);
    expect(v.findings).toHaveLength(0);
    expect(v.rejected.reasons).toContain("source_url_not_returned_by_tools");
  });
  it("matches URLs after normalization (fragment, trailing slash, host case)", () => {
    expect(
      run([
        finding({
          sources: [
            {
              url: `${URL_A.toUpperCase().replace("HTTPS", "https")}/#frag`,
              title: "t",
              excerpt: "",
            },
          ],
        }),
      ]).findings,
    ).toHaveLength(0);
    expect(
      run([finding({ sources: [{ url: `${URL_A}/#frag`, title: "t", excerpt: "" }] })]).findings,
    ).toHaveLength(1);
  });
  it("facts and inferences need a source; hypotheses do not", () => {
    expect(run([finding({ sources: [] })]).findings).toHaveLength(0);
    expect(run([finding({ kind: "inference", sources: [] })]).findings).toHaveLength(0);
    expect(run([finding({ kind: "hypothesis", sources: [] })]).findings).toHaveLength(1);
  });
  it("drops findings or excerpts containing contact data", () => {
    expect(
      run([finding({ statement: `Contact the director at ${email} for details.` })]).findings,
    ).toHaveLength(0);
    expect(
      run([finding({ statement: `Call ${phone} about quality reporting needs.` })]).findings,
    ).toHaveLength(0);
    expect(
      run([finding({ sources: [{ url: URL_A, title: "t", excerpt: email }] })]).findings,
    ).toHaveLength(0);
  });
  it("future or malformed dates are discarded, not trusted", () => {
    expect(run([finding({ evidenceDate: "2031-01-01" })]).findings[0]?.evidenceDate).toBeNull();
    expect(run([finding({ evidenceDate: "last spring" })]).findings[0]?.evidenceDate).toBeNull();
    expect(run([finding({ evidenceDate: "2026" })]).findings[0]?.evidenceDate).toBe("2026");
  });
  it("opportunities cannot cite findings that did not survive and downgrade to hypothesis", () => {
    const v = run([finding(), finding({ sources: [] })], {
      opportunities: [
        {
          title: "Quality reporting",
          basis: "supported_inference",
          rationale: "Follows from the cited finding.",
          findingIds: ["f1"],
          discoveryQuestion: "How is this tracked today?",
        },
        {
          title: "Phantom",
          basis: "supported_inference",
          rationale: "Cites a dropped finding only.",
          findingIds: ["f2"],
          discoveryQuestion: "What happens here today?",
        },
      ],
    });
    expect(v.opportunities.map((o) => o.basis)).toEqual(["supported_inference", "hypothesis"]);
    expect(v.opportunities[1]?.findingIds).toEqual([]);
  });
  it("non-object output is rejected as a whole", () => {
    expect(validateResearchOutput("not json", ctx)).toEqual({
      ok: false,
      reason: "output_not_an_object",
    });
  });
  it("is bounded: more than 24 findings are truncated", () => {
    expect(run(Array.from({ length: 60 }, () => finding())).findings).toHaveLength(24);
  });
});

const baseInput = (research: ResearchEvidence | null): QualificationInput => ({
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
  py2024: new Map<string, Cell>(
    Object.entries({
      N_AB: present(20_000),
      EarnSaveLoss: present(1_000_000),
      Risk_Model: present("Two-Sided"),
      Met_QPS: present(true),
      AIP: present(false),
    }),
  ),
  participantCount: 10,
  research,
  asOf: research?.completedAt.slice(0, 10) ?? "2026-06-15",
});
const dim = (q: ReturnType<typeof scoreOrganization>, k: string) =>
  q.dimensions.find((d) => d.key === k) as ReturnType<
    typeof scoreOrganization
  >["dimensions"][number];

describe("deterministic scoring from validated research", () => {
  it("without research the three dimensions stay unknown (coverage 50)", () => {
    const q = scoreOrganization(baseInput(null));
    expect(q.coverage).toBe(50);
    expect(["need", "readiness", "timing"].map((k) => dim(q, k).tier)).toEqual([null, null, null]);
  });
  it("direct attribution plus the dimension's signal is Strong; a lesser signal is Moderate; no signal is Unknown", () => {
    const v = run([
      finding({ signal: "workforce_or_capacity" }),
      finding({
        topic: "readiness",
        signal: "technology_initiative",
        statement: "The ACO runs a population health platform across practices.",
      }),
      finding({
        topic: "timing",
        signal: "leadership_change",
        statement: "A new chief executive was appointed this year.",
      }),
    ]);
    const q = scoreOrganization(baseInput(evidenceFrom("run1", NOW, v, eligibleAll)));
    expect(dim(q, "need")).toMatchObject({ status: "strong", tier: 100 });
    expect(dim(q, "readiness")).toMatchObject({ status: "strong", tier: 100 });
    expect(dim(q, "timing")).toMatchObject({ status: "moderate", tier: 50 }); // indirect event
    expect(q.coverage).toBe(50 + 25 + 15 + 10);
    expect(dim(q, "need").evidence[0]).toMatchObject({ dataset: "ai_research" });
    // Direct attribution without a qualifying signal does not score.
    const unlabelled = scoreOrganization(
      baseInput(evidenceFrom("run1", NOW, run([finding()]), eligibleAll)),
    );
    expect(dim(unlabelled, "need").tier).toBeNull();
  });
  it("source count never changes a status (two independent sources are not stronger)", () => {
    const one = run([finding({ signal: "quality_performance_pressure" })]);
    const two = run([
      finding({ signal: "quality_performance_pressure" }),
      finding({
        signal: "quality_performance_pressure",
        sources: [{ url: URL_B, title: "r", excerpt: "" }],
        statement: "A second independent source describes the same coordination difficulty.",
      }),
    ]);
    const tierOf = (v: typeof one) =>
      dim(scoreOrganization(baseInput(evidenceFrom("r", NOW, v, eligibleAll))), "need").tier;
    expect(tierOf(one)).toBe(100);
    expect(tierOf(two)).toBe(100);
  });
  it("inferences, hypotheses and low-confidence facts never score", () => {
    const v = run([
      finding({ kind: "inference", signal: "workforce_or_capacity" }),
      finding({ kind: "hypothesis", sources: [], signal: "workforce_or_capacity" }),
      finding({ confidence: "low", signal: "workforce_or_capacity" }),
    ]);
    const q = scoreOrganization(baseInput(evidenceFrom("run1", NOW, v, eligibleAll)));
    expect(dim(q, "need").tier).toBeNull();
    expect(dim(q, "need").unknownReason).toMatch(/Unknown, not Not met/);
  });
  it("timing needs a fact dated within 12 months of the run", () => {
    const at = (evidenceDate: string | null) =>
      scoreOrganization(
        baseInput(
          evidenceFrom(
            "r",
            NOW,
            run([finding({ topic: "timing", signal: "new_initiative", evidenceDate })]),
            eligibleAll,
          ),
        ),
      );
    expect(dim(at("2026-06-15"), "timing").tier).toBe(100);
    expect(dim(at("2024-01-10"), "timing").tier).toBeNull();
    expect(dim(at(null), "timing").tier).toBeNull();
  });
  it("full evidence lets the group rules apply (coverage >= 70)", () => {
    const v = run([
      finding({ signal: "workforce_or_capacity" }),
      finding({
        topic: "readiness",
        signal: "technology_initiative",
        statement: "A named informatics lead owns the quality platform rollout.",
      }),
      finding({
        topic: "timing",
        signal: "new_initiative",
        evidenceDate: "2026-10",
        statement: "A new analytics program launches in January 2027.",
      }),
    ]);
    const q = scoreOrganization(baseInput(evidenceFrom("r", NOW, v, eligibleAll)));
    expect(q.coverage).toBe(100);
    expect(q.observedFit).toBe(90);
    expect(q.disposition.key).toBe("priority");
    expect(q.upperBound).toBe(q.lowerBound);
  });
  it("is reproducible", () => {
    const e = evidenceFrom("r", NOW, run([finding()]), eligibleAll);
    expect(JSON.stringify(scoreOrganization(baseInput(e)))).toBe(
      JSON.stringify(scoreOrganization(baseInput(e))),
    );
  });
});

describe("budget arithmetic", () => {
  it("costs usage with verified Sonnet 5.5 and web-search prices, rounded up", () => {
    expect(costMicros({ ...emptyUsage(), inputTokens: 1_000_000 })).toBe(2_000_000);
    expect(costMicros({ ...emptyUsage(), outputTokens: 1_000_000 })).toBe(10_000_000);
    expect(costMicros({ ...emptyUsage(), searches: 3 })).toBe(30_000);
    expect(costMicros({ ...emptyUsage(), cacheReadTokens: 1 })).toBe(1);
  });
  it("reservations are below the hard cap and three runs plus outreach fit", () => {
    expect(RESEARCH_RESERVE_MICROS).toBeLessThan(1_100_000);
    expect(3 * RESEARCH_RESERVE_MICROS + 5 * OUTREACH_RESERVE_MICROS).toBeLessThan(
      HARD_BUDGET_LIMIT_MICROS,
    );
  });
  it("admission refuses when spend plus reservations would exceed the limit or the run cap is reached", () => {
    const s = {
      limitMicros: 5_000_000,
      spentMicros: 4_200_000,
      reservedMicros: 0,
      realRunsStarted: 1,
      realRunsLimit: 3,
    };
    expect(canReserve(s, RESEARCH_RESERVE_MICROS, true)).toEqual({
      ok: false,
      reason: "budget_exhausted",
    });
    expect(
      canReserve({ ...s, spentMicros: 0, realRunsStarted: 3 }, RESEARCH_RESERVE_MICROS, true),
    ).toEqual({ ok: false, reason: "run_limit_reached" });
    expect(canReserve({ ...s, spentMicros: 0 }, RESEARCH_RESERVE_MICROS, true)).toEqual({
      ok: true,
    });
    expect(
      canReserve({ ...s, spentMicros: 0, realRunsStarted: 3 }, OUTREACH_RESERVE_MICROS, false),
    ).toEqual({ ok: true });
  });
});

describe("administrative hiring through the existing research pipeline (M4.3)", () => {
  const hiring = (over: Record<string, unknown> = {}) =>
    finding({
      topic: "need",
      signal: "administrative_hiring",
      statement: "Example Health is hiring a patient scheduler (posted 2026-12-01).",
      evidenceDate: "2026-12-01",
      ...over,
    });
  const assessAs =
    (attribution: "direct" | "participant" | "parent_affiliate" | "unresolved"): Assessor =>
    () => ({
      attribution: { attribution, basis: "test" },
      verification: { outcome: "verified", url: null },
    });

  it("passes validation as an ordinary fact with the shared signal vocabulary", () => {
    const v = run([hiring()]);
    expect(v.findings[0]?.signal).toBe("administrative_hiring");
  });

  it("only eligible (direct or participant, verified) postings reach scoring; parent or unresolved do not", () => {
    const v = run([hiring()]);
    for (const a of ["parent_affiliate", "unresolved"] as const) {
      expect(evidenceFrom("r", NOW, v, assessAs(a)).facts).toHaveLength(0);
    }
    expect(evidenceFrom("r", NOW, v, assessAs("participant")).facts[0]?.attribution).toBe(
      "participant",
    );
    expect(evidenceFrom("r", NOW, v, assessAs("direct")).facts[0]?.attribution).toBe("direct");
  });

  it("the same posting republished on two sites stays one independence group", () => {
    const v = run([
      hiring(),
      hiring({ sources: [{ url: URL_B, title: "Board", excerpt: "same posting" }] }),
    ]);
    const facts = evidenceFrom("r", NOW, v, assessAs("direct")).facts;
    expect(facts).toHaveLength(2);
    expect(new Set(facts.map((f) => f.group)).size).toBe(1);
  });
});
