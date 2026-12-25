import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../domain/qualification/config";
import { classifyFact } from "../domain/qualification/evidence";
import { scoreOrganization } from "../domain/qualification/score";
import type { QualificationInput } from "../domain/qualification/types";
import { checkKey, makeAssessor } from "../domain/research/assess";
import { evidenceFrom } from "../domain/research/evidence";
import type { EvidenceNature, Finding, ResearchResult } from "../domain/research/types";
import { validateResearchOutput } from "../domain/research/validate";

const AS_OF = "2026-12-21";
const RUN = "2026-12-21T12:00:00.000Z";
const SUBJECT = {
  externalId: "A9999",
  name: "Meridian Health Collaborative ACO",
  participantNames: ["SAMPLE FAMILY MEDICINE PC"],
};
const URL_OK = "https://aco.example.test/page";

type Over = Partial<Finding> & { evidenceNature?: EvidenceNature | undefined };
const finding = (id: string, over: Over): Finding => {
  const { evidenceNature, ...rest } = over;
  return {
    id,
    kind: "fact",
    topic: "need",
    signal: null,
    statement: "Meridian Health Collaborative ACO published this on its own page.",
    evidenceDate: "2026-06",
    confidence: "medium",
    sources: [
      {
        url: URL_OK,
        title: "Meridian Health Collaborative ACO",
        retrievedAt: RUN,
        excerpt: "Meridian Health Collaborative ACO: an excerpt that was found on the page",
      },
    ],
    ...(evidenceNature !== undefined ? { evidenceNature } : {}),
    ...rest,
  };
};

const resultOf = (findings: Finding[]): ResearchResult => ({
  summary: "",
  findings,
  opportunities: [],
  unknowns: [],
  rejected: { count: 0, reasons: [] },
});

/** Every finding's source is verified, so only attribution, labelling, signal and freshness decide. */
const evidenceOf = (findings: Finding[]) => {
  const checks = new Map(
    findings.flatMap((f) =>
      f.sources.map((s) => [checkKey(f.id, s.url), "verified" as const] as const),
    ),
  );
  return evidenceFrom("run", RUN, resultOf(findings), makeAssessor(SUBJECT, checks));
};

const INPUT: Omit<QualificationInput, "research"> = {
  externalId: SUBJECT.externalId,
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
  asOf: AS_OF,
};
const score = (findings: Finding[] | null) =>
  scoreOrganization(
    { ...INPUT, research: findings ? evidenceOf(findings) : null },
    { revision: 1, settings: DEFAULT_SETTINGS, policyKey: "t" },
  );
const statusOf = (q: ReturnType<typeof score>, key: string) =>
  q.dimensions.find((d) => d.key === key)?.status ?? null;

describe("need requires a documented burden, not just a performance gap", () => {
  const measure = (nature: EvidenceNature | undefined) =>
    finding("f1", {
      topic: "need",
      signal: "quality_performance_pressure",
      statement:
        "Meridian Health Collaborative ACO reported a score on one quality measure well below its benchmark. The source does not describe any operational burden.",
      ...(nature !== undefined ? { evidenceNature: nature } : {}),
    });

  it("a verified below-average measure without a documented burden does not make need Strong or Moderate", () => {
    const q = score([measure("reported_measure")]);
    expect(statusOf(q, "need")).toBeNull();
  });

  it("an unlabelled new finding is treated as not documented (fail closed)", () => {
    expect(statusOf(score([measure("unspecified")]), "need")).toBeNull();
    expect(statusOf(score([measure("other")]), "need")).toBeNull();
  });

  it("the measure still passes eligibility; only the need mapping refuses it", () => {
    expect(evidenceOf([measure("reported_measure")]).facts.map((f) => f.id)).toEqual(["f1"]);
  });

  it("a verified statement that explicitly documents the burden is Strong need", () => {
    const burden = finding("f1", {
      topic: "need",
      signal: "quality_performance_pressure",
      evidenceNature: "documented_need",
      statement:
        "Meridian Health Collaborative ACO states in its own report that manual quality reporting exceeds its staff capacity.",
    });
    expect(statusOf(score([burden]), "need")).toBe("strong");
  });

  it("a documented burden stated for a CMS-listed participant is Moderate", () => {
    const burden = finding("f1", {
      topic: "need",
      signal: "workforce_or_capacity",
      evidenceNature: "documented_need",
      statement: "SAMPLE FAMILY MEDICINE PC says staffing shortages limit its referral follow-up.",
      sources: [
        {
          url: "https://practice.example.test/about",
          title: "Sample Family Medicine",
          retrievedAt: RUN,
          excerpt: "SAMPLE FAMILY MEDICINE PC: an excerpt that was found on the page",
        },
      ],
    });
    expect(statusOf(score([burden]), "need")).toBe("moderate");
  });

  it("facts stored before the label existed keep their original treatment", () => {
    expect(statusOf(score([measure(undefined)]), "need")).toBe("strong");
  });

  it("an explicit contract or risk change is not a burden claim and is unaffected", () => {
    const change = finding("f1", {
      topic: "need",
      signal: "risk_or_contract_change",
      evidenceNature: "reported_measure",
      statement: "Meridian Health Collaborative ACO moved to a two-sided risk track.",
    });
    expect(statusOf(score([change]), "need")).toBe("moderate");
  });
});

describe("administrative hiring is unchanged", () => {
  it("a current, relevant, verified posting is still Moderate need whatever its label", () => {
    for (const nature of ["other", "unspecified", undefined] as const) {
      const posting = finding("f1", {
        topic: "need",
        signal: "administrative_hiring",
        evidenceDate: "2026-12-10",
        statement:
          "Meridian Health Collaborative ACO is hiring a Referral Coordinator, posted 2026-12-10.",
        ...(nature !== undefined ? { evidenceNature: nature } : {}),
      });
      expect(statusOf(score([posting]), "need")).toBe("moderate");
    }
  });
});

describe("parent-system evidence is never attributed to the ACO", () => {
  const parent = (signal: Finding["signal"], topic: Finding["topic"]) =>
    finding("f1", {
      topic,
      signal,
      evidenceNature: "documented_need",
      evidenceDate: "2026-11",
      statement:
        "Meridian Health, the parent system, says it is rolling out an enterprise technology program and faces capacity pressure.",
      sources: [
        {
          url: URL_OK,
          title: "Meridian Health news",
          retrievedAt: RUN,
          excerpt: "enterprise rollout excerpt text",
        },
      ],
    });

  it("is ineligible even when verified, fresh, signalled and labelled as a documented need", () => {
    for (const [signal, topic] of [
      ["quality_performance_pressure", "need"],
      ["technology_initiative", "readiness"],
      ["technology_initiative", "timing"],
    ] as const) {
      const f = parent(signal, topic);
      expect(evidenceOf([f]).facts).toHaveLength(0);
      const q = score([f]);
      expect(statusOf(q, "need")).toBeNull();
      expect(statusOf(q, "readiness")).toBeNull();
      expect(statusOf(q, "timing")).toBeNull();
    }
  });
});

describe("verified contextual findings do not affect qualification", () => {
  it("leave fit, coverage and every dimension exactly as without research", () => {
    const context = [
      finding("f1", { topic: "context", signal: null, evidenceNature: "other" }),
      finding("f2", { topic: "context", signal: "other", evidenceNature: "reported_measure" }),
      finding("f3", { topic: "context", signal: "technology_initiative", evidenceNature: "other" }),
    ];
    const withContext = score(context);
    const without = score(null);
    expect(evidenceOf(context).facts).toHaveLength(3);
    expect(withContext.observedFit).toBe(without.observedFit);
    expect(withContext.coverage).toBe(without.coverage);
    expect(withContext.dimensions.map((d) => d.status)).toEqual(
      without.dimensions.map((d) => d.status),
    );
  });
});

describe("validation of the evidenceNature label", () => {
  const raw = (extra: Record<string, unknown>) => ({
    summary: "s",
    findings: [
      {
        kind: "fact",
        topic: "need",
        signal: "quality_performance_pressure",
        statement: "A statement that is long enough to pass validation.",
        evidenceDate: "2026-06",
        confidence: "medium",
        sources: [{ url: URL_OK, title: "t", excerpt: "an excerpt that was found" }],
        ...extra,
      },
    ],
    opportunities: [],
    unknowns: [],
  });
  const ctx = { seenUrls: new Set([URL_OK]), retrievedAt: RUN };
  const natureOf = (extra: Record<string, unknown>) => {
    const out = validateResearchOutput(raw(extra), ctx);
    if (!out.ok) throw new Error(out.reason);
    return out.value.findings[0]?.evidenceNature;
  };

  it("keeps a valid label", () => {
    expect(natureOf({ evidenceNature: "documented_need" })).toBe("documented_need");
    expect(natureOf({ evidenceNature: "reported_measure" })).toBe("reported_measure");
  });

  it("maps a missing or invalid label to unspecified, never to documented_need", () => {
    expect(natureOf({})).toBe("unspecified");
    expect(natureOf({ evidenceNature: "definitely_a_burden" })).toBe("unspecified");
  });

  it("classifyFact has no path that promotes a fact on the label alone", () => {
    const base = {
      id: "f1",
      topic: "need" as const,
      signal: "other" as const,
      attribution: "direct" as const,
      statement: "x",
      evidenceDate: "2026-06",
      domain: "d",
      group: "g",
      url: URL_OK,
      evidenceNature: "documented_need" as const,
    };
    expect(classifyFact("need", base, Date.parse(AS_OF))).toBeNull();
  });
});
