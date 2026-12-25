import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../domain/qualification/config";
import {
  ADMIN_HIRING_MAX_AGE_DAYS,
  classifyFact,
  classifyResearch,
  isAdministrativeRole,
} from "../domain/qualification/evidence";
import { scoreOrganization } from "../domain/qualification/score";
import { statusLabel } from "../domain/qualification/status";
import type { QualificationInput } from "../domain/qualification/types";
import type { ResearchEvidence } from "../domain/research/types";
import { SIGNAL_TYPES } from "../domain/research/types";

const RUN = "2026-12-10T12:00:00.000Z";
const RUN_MS = Date.parse(RUN);
type Fact = ResearchEvidence["facts"][number];
const dayBefore = (n: number) => new Date(RUN_MS - n * 86_400_000).toISOString().slice(0, 10);

const posting = (over: Partial<Fact> = {}): Fact => ({
  id: "p1",
  topic: "need",
  signal: "administrative_hiring",
  attribution: "direct",
  statement:
    "Example Health Partners is hiring a Medical Administrative Assistant for its referral desk (posted on its careers page).",
  evidenceDate: dayBefore(10),
  domain: "careers.example-aco.test",
  group: "example-aco",
  url: "https://careers.example-aco.test/jobs/1",
  ...over,
});
const evidence = (facts: Fact[]): ResearchEvidence => ({
  runId: "run1",
  completedAt: RUN,
  eligibleKey: facts.map((f) => f.id).join(","),
  facts,
});

const INPUT: Omit<QualificationInput, "research"> = {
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
  asOf: RUN.slice(0, 10),
};
const score = (facts: Fact[] | null, settings = DEFAULT_SETTINGS) =>
  scoreOrganization(
    { ...INPUT, research: facts ? evidence(facts) : null },
    { revision: 1, settings, policyKey: "t" },
  );
const dim = (q: ReturnType<typeof score>, k: string) => {
  const d = q.dimensions.find((x) => x.key === k);
  if (!d) throw new Error(`no dimension ${k}`);
  return d;
};

describe("administrative hiring signal (M4.3)", () => {
  it("is part of the shared signal vocabulary, not a new dimension", () => {
    expect(SIGNAL_TYPES).toContain("administrative_hiring");
    expect(score([posting()]).dimensions).toHaveLength(6);
  });

  it("a recent, relevant, direct posting is Moderate need and never Strong", () => {
    expect(classifyFact("need", posting(), RUN_MS)).toBe("moderate");
    expect(dim(score([posting()]), "need").status).toBe("moderate");
  });

  it("participant attribution that meets the existing requirement is Moderate", () => {
    expect(classifyFact("need", posting({ attribution: "participant" }), RUN_MS)).toBe("moderate");
  });

  it("the 60-day boundary is inclusive; 61 days, undated, month-only and future dates are not signals", () => {
    expect(ADMIN_HIRING_MAX_AGE_DAYS).toBe(60);
    expect(classifyFact("need", posting({ evidenceDate: dayBefore(60) }), RUN_MS)).toBe("moderate");
    expect(classifyFact("need", posting({ evidenceDate: dayBefore(61) }), RUN_MS)).toBeNull();
    expect(classifyFact("need", posting({ evidenceDate: null }), RUN_MS)).toBeNull();
    expect(classifyFact("need", posting({ evidenceDate: "2026-12" }), RUN_MS)).toBeNull();
    expect(classifyFact("need", posting({ evidenceDate: "2026-12-30" }), RUN_MS)).toBeNull();
  });

  it("unrelated and clinical roles, and closed postings, stay contextual", () => {
    for (const statement of [
      "The ACO is hiring a Registered Nurse for its cardiology clinic.",
      "The ACO is hiring a Chief Financial Officer.",
      "Example Health is hiring a receptionist. This posting has expired.",
      "Example Health filled its scheduling coordinator role.",
    ]) {
      expect(classifyFact("need", posting({ statement }), RUN_MS)).toBeNull();
    }
    for (const statement of [
      "Hiring a patient scheduler",
      "Hiring a front desk receptionist",
      "Hiring a referral coordinator",
      "Hiring care coordination support staff",
      "Hiring a prior authorization specialist",
      "Hiring a patient outreach coordinator",
      "Hiring a medical records clerk",
    ]) {
      expect(isAdministrativeRole(statement)).toBe(true);
    }
  });

  it("a fact without derived attribution is ignored", () => {
    expect(classifyFact("need", posting({ attribution: undefined as never }), RUN_MS)).toBeNull();
  });

  it("multiple or duplicate postings do not raise the status above Moderate", () => {
    const many = [posting(), posting({ id: "p2", url: "https://x.test/2" }), posting({ id: "p3" })];
    expect(classifyResearch("need", evidence(many), RUN.slice(0, 10)).status).toBe("moderate");
    expect(dim(score(many), "need").status).toBe("moderate");
  });

  it("hiring is never counted in another dimension, even if mislabelled to another topic", () => {
    const base = score(null);
    const withHiring = score([posting()]);
    for (const k of ["financial", "vbc", "readiness", "scale", "timing"]) {
      expect(dim(withHiring, k).status).toBe(dim(base, k).status);
    }
    for (const topic of ["timing", "readiness", "financial"] as const) {
      const f = posting({ topic });
      expect(classifyFact(topic, f, RUN_MS)).toBeNull();
    }
  });

  it("existing Strong evidence still wins and keeps its own rationale", () => {
    const strong: Fact = posting({
      id: "s1",
      signal: "workforce_or_capacity",
      statement: "The ACO reports a staffing shortage that delays patient referrals.",
      evidenceDate: null,
    });
    const q = score([posting(), strong]);
    expect(dim(q, "need").status).toBe("strong");
    expect(dim(q, "need").rationale).not.toMatch(/Administrative hiring/);
  });

  it("states that hiring is a signal, not a confirmed problem or buying intent", () => {
    const r = dim(score([posting()]), "need").rationale;
    expect(r).toMatch(/Administrative hiring/);
    expect(r).toMatch(
      /not confirmed workflow inefficiency, purchasing intent or financial capacity/,
    );
  });

  it("absence of postings is Unknown, not Not met", () => {
    const q = score([]);
    expect(dim(q, "need").status).toBeNull();
    expect(statusLabel(dim(q, "need"))).toBe("Unknown");
  });

  it("a disabled Need dimension ignores hiring and stays Disabled, outside coverage", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      need: { enabled: false, weight: 25 },
      financial: { enabled: true, weight: 45 },
    };
    const q = score([posting()], settings);
    expect(statusLabel(dim(q, "need"))).toBe("Disabled");
    expect(dim(q, "need").weight).toBe(0);
    expect(dim(q, "need").configuredWeight).toBe(25);
  });

  it("hiring changes only Need: coverage rises by the Need weight and nothing else moves", () => {
    const base = score([]);
    const q = score([posting()]);
    expect(q.coverage - base.coverage).toBe(25);
    expect(dim(q, "financial").tier).toBe(dim(base, "financial").tier);
    expect(dim(q, "timing").tier).toBe(dim(base, "timing").tier);
    expect(dim(q, "readiness").tier).toBe(dim(base, "readiness").tier);
  });
});
