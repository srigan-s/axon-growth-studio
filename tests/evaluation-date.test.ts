import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../domain/qualification/config";
import {
  classifyFact,
  classifyResearch,
  evaluationDateOf,
  evaluationMs,
} from "../domain/qualification/evidence";
import { scoreOrganization } from "../domain/qualification/score";
import type { QualificationInput } from "../domain/qualification/types";
import type { ResearchEvidence } from "../domain/research/types";

/**
 * M4.5: time-bound evidence ages against the EVALUATION date (asOf), never against the research
 * completion date. The research run happened on 2026-12-10; the same evidence is evaluated on other days.
 */
const RUN = "2026-12-10T12:00:00.000Z";
type Fact = ResearchEvidence["facts"][number];
const plusDays = (ymd: string, n: number) =>
  new Date(Date.parse(ymd) + n * 86_400_000).toISOString().slice(0, 10);

const fact = (over: Partial<Fact> = {}): Fact => ({
  id: "f1",
  topic: "need",
  signal: "administrative_hiring",
  attribution: "direct",
  statement:
    "Example Health Partners is hiring a Receptionist for its patient access desk (careers page).",
  evidenceDate: "2026-12-01",
  domain: "careers.example-aco.test",
  group: "example-aco",
  url: "https://careers.example-aco.test/jobs/1",
  ...over,
});
const evidence = (facts: Fact[]): ResearchEvidence => ({
  runId: "run-1",
  completedAt: RUN,
  eligibleKey: facts.map((f) => f.id).join(","),
  facts,
});
const INPUT = (research: ResearchEvidence | null, asOf: string): QualificationInput => ({
  externalId: "A0001",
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
  research,
  asOf,
});
const score = (r: ResearchEvidence | null, asOf: string) =>
  scoreOrganization(INPUT(r, asOf), { revision: 1, settings: DEFAULT_SETTINGS, policyKey: "t" });
const dim = (q: ReturnType<typeof score>, k: string) => {
  const d = q.dimensions.find((x) => x.key === k);
  if (!d) throw new Error(k);
  return d;
};

describe("evaluation date", () => {
  it("is a day string; malformed dates are rejected loudly, never defaulted", () => {
    expect(evaluationDateOf(Date.UTC(2026, 11, 20, 23, 59))).toBe("2026-12-20");
    expect(evaluationMs("2026-12-20")).toBe(Date.UTC(2026, 11, 20));
    expect(evaluationMs("2026-12")).toBeNull();
    expect(evaluationMs("")).toBeNull();
    expect(() => classifyResearch("need", evidence([fact()]), "soon")).toThrow(/evaluation date/);
  });

  it("administrative hiring: exactly 60 days old is Moderate, 61 days is not, at any evaluation date", () => {
    const posted = "2026-12-01";
    const r = evidence([fact({ evidenceDate: posted })]);
    expect(classifyResearch("need", r, plusDays(posted, 60)).status).toBe("moderate");
    expect(classifyResearch("need", r, plusDays(posted, 61)).status).toBeNull();
    // The research ran 9 days after posting, yet freshness follows the evaluation date alone.
    expect(classifyResearch("need", r, plusDays(posted, 100)).status).toBeNull();
    expect(
      classifyFact("need", fact({ evidenceDate: posted }), Date.parse(plusDays(posted, 60))),
    ).toBe("moderate");
    expect(
      classifyFact("need", fact({ evidenceDate: posted }), Date.parse(plusDays(posted, 61))),
    ).toBeNull();
  });

  it("the same research gives different current scores on different days, and reproduces for a past date", () => {
    const r = evidence([fact({ evidenceDate: "2026-12-01" })]);
    const early = score(r, "2026-12-20");
    const late = score(r, "2027-03-01");
    const earlyAgain = score(r, "2026-12-20");
    expect(dim(early, "need").status).toBe("moderate");
    expect(dim(late, "need").status).toBeNull();
    expect(dim(late, "need").unknownReason).toMatch(/aged out as of 2027-03-01/);
    expect(dim(late, "need").unknownReason).toMatch(/historical evidence/);
    // Ageing lowers coverage and the numerator; the earlier evaluation is exactly reproducible.
    expect(late.coverage).toBeLessThan(early.coverage);
    expect(late.numerator).toBeLessThan(early.numerator);
    expect(JSON.stringify(earlyAgain)).toBe(JSON.stringify(early));
  });

  it("evaluating at the research date reproduces the pre-M4.5 behavior", () => {
    const r = evidence([fact({ evidenceDate: "2026-10-12" })]); // 59 days before the run
    expect(classifyResearch("need", r, RUN.slice(0, 10)).status).toBe("moderate");
  });

  it("timing and financial 12-month recency: 365 days is current, 366 days is not (evaluation date)", () => {
    const dated = "2026-01-15";
    const timing = fact({
      id: "t1",
      topic: "timing",
      signal: "new_initiative",
      evidenceDate: dated,
    });
    const money = fact({
      id: "m1",
      topic: "financial",
      signal: "funding_or_investment",
      evidenceDate: dated,
    });
    const r = evidence([timing, money]);
    expect(classifyResearch("timing", r, plusDays(dated, 365)).status).toBe("strong");
    expect(classifyResearch("timing", r, plusDays(dated, 366)).status).toBeNull();
    expect(classifyResearch("financial", r, plusDays(dated, 365)).status).toBe("strong");
    expect(classifyResearch("financial", r, plusDays(dated, 366)).status).toBeNull();
    // The run (2026-12-10) was within 12 months; a later evaluation is not.
    expect(classifyResearch("timing", r, "2027-03-01").aged).toBe(1);
  });

  it("need and readiness have no recency window: an old dated fact does not age out", () => {
    const need = fact({
      id: "n1",
      signal: "workforce_or_capacity",
      statement: "Staffing shortages strain the ACO.",
      evidenceDate: "2020-01-01",
    });
    const ready = fact({
      id: "r1",
      topic: "readiness",
      signal: "technology_initiative",
      evidenceDate: "2020-01-01",
    });
    const r = evidence([need, ready]);
    expect(classifyResearch("need", r, "2030-01-01").status).toBe("strong");
    expect(classifyResearch("readiness", r, "2030-01-01").status).toBe("strong");
  });

  it("aged-out evidence stays in the research evidence; only the current status changes", () => {
    const r = evidence([fact()]);
    const q = score(r, "2027-06-01");
    expect(r.facts).toHaveLength(1);
    expect(r.facts[0]?.evidenceDate).toBe("2026-12-01");
    expect(dim(q, "need").status).toBeNull();
    expect(dim(q, "need").evidence).toEqual([]);
    // Existing Strong evidence is unaffected by an aged posting.
    const strong = fact({
      id: "s1",
      signal: "workforce_or_capacity",
      statement: "Staffing shortages strain the ACO.",
      evidenceDate: "2026-11-01",
    });
    const mixed = score(evidence([fact(), strong]), "2027-06-01");
    expect(dim(mixed, "need").status).toBe("strong");
  });

  it("changes nothing for dimensions without time-bound evidence", () => {
    const r = evidence([fact()]);
    const a = score(r, "2026-12-20");
    const b = score(r, "2028-12-20");
    for (const k of ["financial", "vbc", "scale", "readiness", "timing"]) {
      expect(dim(b, k).status).toBe(dim(a, k).status);
    }
  });
});
