import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseParticipantsCsv } from "../domain/participants/parse";
import { parsePy2024Csv } from "../domain/performance/py2024";
import {
  filterAndSortByQualification,
  qualify,
  rosterFactsOf,
  summarize,
} from "../domain/qualification/assemble";
import { computeFit, dispositionFor, scoreOrganization } from "../domain/qualification/score";
import type { QualificationInput } from "../domain/qualification/types";
import type { Cell } from "../domain/values";
import { missing, present } from "../domain/values";

const roster = (
  over: Partial<QualificationInput["roster"]> = {},
): QualificationInput["roster"] => ({
  status: "active",
  track: "enhanced",
  aip: false,
  pss: false,
  advPay: false,
  aim: false,
  pcFlex: false,
  ...over,
});
const py = (o: Record<string, Cell> = {}) =>
  new Map<string, Cell>(
    Object.entries({
      N_AB: present(12000),
      EarnSaveLoss: present(2_500_000),
      Risk_Model: present("One-Sided"),
      Met_QPS: present(true),
      AIP: present(false),
      ...o,
    }),
  );
const input = (over: Partial<QualificationInput> = {}): QualificationInput => ({
  externalId: "A9001",
  roster: roster(),
  py2024: py(),
  participantCount: 10,
  asOf: over.research?.completedAt?.slice(0, 10) ?? "2026-06-15",
  ...over,
});
const dim = (q: ReturnType<typeof scoreOrganization>, key: string) =>
  q.dimensions.find((d) => d.key === key) as ReturnType<
    typeof scoreOrganization
  >["dimensions"][number];

describe("scoring arithmetic (policy formulas, integer numerators)", () => {
  it("computeFit matches the policy: coverage, lower and upper bound", () => {
    const f = computeFit([
      { weight: 25, tier: null },
      { weight: 20, tier: 50 },
      { weight: 20, tier: 75 },
      { weight: 15, tier: null },
      { weight: 10, tier: 75 },
      { weight: 10, tier: null },
    ]);
    expect(f).toMatchObject({
      coverage: 50,
      numerator: 1000 + 1500 + 750,
      lowerBound: 32.5,
      upperBound: 82.5,
    });
    expect(f.observedFit).toBe(65); // 3250 / 50
  });
  it("all unknown means no observed fit, and unknown is never zero", () => {
    expect(computeFit([{ weight: 25, tier: null }])).toMatchObject({
      coverage: 0,
      numerator: 0,
      upperBound: 100,
      observedFit: null,
    });
    expect(computeFit([{ weight: 25, tier: 0 }]).coverage).toBe(25); // a real zero tier IS known evidence
  });
});

describe("scale statuses (N_AB bands, PY2024)", () => {
  const tierFor = (n: number) =>
    dim(scoreOrganization(input({ py2024: py({ N_AB: present(n) }) })), "scale").tier;
  it("bins at the documented boundaries", () => {
    // Not met below 5,000, Moderate 5,000-14,999, Strong from 15,000 (D48).
    expect([1, 4999, 5000, 14999, 15000, 49999, 50000].map(tierFor)).toEqual([
      0, 0, 50, 50, 100, 100, 100,
    ]);
  });
  it("0, suppressed, missing or no PY2024 record are unknown, never Not met", () => {
    expect(tierFor(0)).toBeNull();
    for (const cell of [{ state: "suppressed", raw: "*" } as Cell, missing()]) {
      expect(
        dim(scoreOrganization(input({ py2024: py({ N_AB: cell }) })), "scale").tier,
      ).toBeNull();
    }
    const none = scoreOrganization(input({ py2024: null }));
    expect(dim(none, "scale")).toMatchObject({ tier: null });
    expect(dim(none, "scale").unknownReason).toMatch(/absence is not interpreted as zero/);
  });
  it("cites the performance year beside the value", () => {
    const d = dim(scoreOrganization(input()), "scale");
    expect(d.evidence[0]).toMatchObject({
      dataset: "mssp_py2024_results",
      period: "PY2024",
      column: "N_AB",
      display: "12,000",
    });
    expect(d.rationale).toContain("PY2024");
  });
});

describe("financial capacity (amendments 1 and 4)", () => {
  const fin = (cell: Cell, over: Partial<QualificationInput> = {}) =>
    scoreOrganization(input({ py2024: py({ EarnSaveLoss: cell }), ...over }));
  it("positive earned savings -> Moderate 'historical earned payments'", () => {
    const d = dim(fin(present(19361418)), "financial");
    expect(d.status).toBe("moderate");
    expect(d.tier).toBe(50);
    expect(d.rationale).toContain("$19.4M");
  });
  it("zero and negative are Not met (no stronger evidence), and the signed value is preserved as evidence", () => {
    for (const v of [0, -1234567]) {
      const q = fin(present(v));
      expect(dim(q, "financial")).toMatchObject({ status: "not_met", tier: 0 });
      expect(q.indicators.financial.earnSaveLoss).toBe(v);
      expect(dim(q, "financial").evidence).toHaveLength(1);
    }
  });
  it("suppressed, missing, not applicable and absent records are unknown with distinct reasons", () => {
    const reasons = [
      fin({ state: "suppressed", raw: "*" } as Cell),
      fin(missing()),
      fin({ state: "not_applicable", raw: "-" } as Cell),
    ].map((q) => dim(q, "financial").unknownReason);
    expect(new Set(reasons).size).toBe(3);
    expect(dim(scoreOrganization(input({ py2024: null })), "financial").tier).toBeNull();
  });
  it("AIP and PSS are funding context only: they never lift the financial status", () => {
    const q = scoreOrganization(
      input({
        roster: roster({ aip: true, pss: true }),
        py2024: py({ EarnSaveLoss: present(-5) }),
      }),
    );
    expect(dim(q, "financial").status).toBe("not_met");
  });
  it("never claims a procurement budget", () => {
    const q = scoreOrganization(input());
    expect(q.indicators.financial.procurementBudget).toBe("unknown");
    expect(q.why.some((w) => /procurement budget is unknown/i.test(w.text))).toBe(true);
    expect(dim(q, "financial").status).not.toBe("strong"); // Strong needs direct research evidence
  });
});

describe("value-based care alignment (D48: risk model, 2026 vs PY2024 precedence)", () => {
  const v = (r: Partial<QualificationInput["roster"]>, risk: string | null) =>
    scoreOrganization(
      input({
        roster: roster(r),
        py2024: risk === null ? py({ Risk_Model: missing() }) : py({ Risk_Model: present(risk) }),
      }),
    );
  it("2026 Enhanced track is two-sided: Strong, and it outranks an older PY2024 one-sided record", () => {
    expect(dim(v({ track: "enhanced" }, "Two-Sided"), "vbc")).toMatchObject({
      status: "strong",
      tier: 100,
    });
    const older = dim(v({ track: "enhanced" }, "One-Sided"), "vbc");
    expect(older.status).toBe("strong");
    expect(older.rationale).toMatch(/current period and takes precedence/);
  });
  it("Basic track: PY2024 Two-Sided is Strong, One-Sided is Moderate, no risk model is Unknown", () => {
    expect(dim(v({ track: "basic" }, "Two-Sided"), "vbc").status).toBe("strong");
    expect(dim(v({ track: "basic" }, "One-Sided"), "vbc")).toMatchObject({
      status: "moderate",
      tier: 50,
    });
    const none = dim(v({ track: "basic" }, null), "vbc");
    expect(none).toMatchObject({ status: null, tier: null });
    expect(none.unknownReason).toMatch(/Basic track without a PY2024 risk model/);
  });
  it("an unknown track needs PY2024 evidence; without it VBC is Unknown, never Not met", () => {
    expect(dim(v({ track: "unknown" }, null), "vbc").tier).toBeNull();
    expect(dim(v({ track: "unknown" }, "One-Sided"), "vbc").status).toBe("moderate");
  });
  it("AIM, Advance Payments, PC Flex, AIP and PSS are listed as context and never change the status", () => {
    const q = scoreOrganization(
      input({
        roster: roster({
          track: "basic",
          aim: true,
          advPay: true,
          pcFlex: true,
          aip: true,
          pss: true,
        }),
        py2024: py({ Risk_Model: present("One-Sided") }),
      }),
    );
    expect(dim(q, "vbc").status).toBe("moderate");
    expect(q.indicators.vbc.differentiators).toHaveLength(5);
  });
  it("historical-only organizations get no current VBC status", () => {
    expect(
      dim(scoreOrganization(input({ roster: roster({ status: "historical_only" }) })), "vbc").tier,
    ).toBeNull();
  });
  it("missing PY2024 does not remove an Enhanced-track status", () => {
    expect(dim(scoreOrganization(input({ py2024: null })), "vbc").tier).toBe(100);
  });
});

describe("coverage, disposition and ranking", () => {
  it("CMS-only evidence tops out at 50% coverage; need/readiness/timing stay unknown", () => {
    const q = scoreOrganization(input());
    expect(q.coverage).toBe(50);
    for (const k of ["need", "readiness", "timing"]) expect(dim(q, k).tier).toBeNull();
    expect(q.disposition.key).toBe("research_required");
    expect(q.observedFit).not.toBeNull();
  });
  it("no PY2024 record: coverage 20 (Enhanced-track VBC only), observed fit withheld below 30", () => {
    const q = scoreOrganization(input({ py2024: null }));
    expect(q.coverage).toBe(20);
    expect(q.observedFit).toBeNull();
    expect(q.lowerBound).toBe(20);
    expect(q.upperBound).toBe(100);
  });
  it("historical_only is not rankable", () => {
    const q = scoreOrganization(input({ roster: roster({ status: "historical_only" }) }));
    expect(q.rankable).toBe(false);
    expect(q.disposition.key).toBe("historical_only");
  });
  it("dispositionFor uses the exact 75 and 70 boundaries on integers", () => {
    const base = { rosterStatus: "active" as const, coverage: 100 };
    expect(dispositionFor({ ...base, numerator: 7500 }).key).toBe("priority");
    expect(dispositionFor({ ...base, numerator: 7499 }).key).toBe("review");
    expect(dispositionFor({ ...base, numerator: 0 }).key).toBe("review");
    // Coverage 70 qualifies; 69 does not, however strong the fit.
    expect(dispositionFor({ ...base, coverage: 70, numerator: 70 * 75 }).key).toBe("priority");
    expect(dispositionFor({ ...base, coverage: 70, numerator: 70 * 75 - 1 }).key).toBe("review");
    expect(dispositionFor({ ...base, coverage: 69, numerator: 6900 }).key).toBe(
      "research_required",
    );
    expect(dispositionFor({ ...base, coverage: 0, numerator: 0 }).key).toBe("research_required");
    expect(
      dispositionFor({ rosterStatus: "historical_only", coverage: 100, numerator: 10000 }).key,
    ).toBe("historical_only");
  });
  it("ranking: lower bound desc, then coverage desc, then ID; unknown scale sorts last, name sort stable", () => {
    const mk = (id: string, name: string, over: Partial<QualificationInput>) => {
      const q = scoreOrganization(input({ externalId: id, ...over }));
      return { externalId: id, name, q: summarize(q, null) };
    };
    const rows = [
      mk("A0003", "Gamma", { py2024: null }),
      mk("A0002", "Beta", {
        py2024: py({ N_AB: present(60000), Risk_Model: present("Two-Sided") }),
      }),
      mk("A0001", "Alpha", {
        py2024: py({ N_AB: present(60000), Risk_Model: present("Two-Sided") }),
      }),
      mk("A0004", "Delta", { py2024: py({ N_AB: present(100) }) }),
    ];
    const order = (f: Parameters<typeof filterAndSortByQualification>[1]) =>
      filterAndSortByQualification(rows, f).map((r) => r.externalId);
    expect(order({})).toEqual(["A0001", "A0002", "A0004", "A0003"]);
    expect(order({ sort: "scale" })).toEqual(["A0001", "A0002", "A0004", "A0003"]);
    expect(order({ sort: "name" })).toEqual(
      ["A0001", "A0002", "A0004", "A0003"].sort((a, b) =>
        (rows.find((r) => r.externalId === a)?.name ?? "").localeCompare(
          rows.find((r) => r.externalId === b)?.name ?? "",
        ),
      ),
    );
    expect(order({ evidence: "py2024" })).not.toContain("A0003");
    expect(order({ vbc: "differentiated" })).toEqual(["A0001", "A0002"]);
    expect(order({ minScale: 100 })).toEqual(["A0001", "A0002"]);
    expect(order({ financial: "earned" })).toHaveLength(3);
  });
  it("is deterministic: same input, identical output", () => {
    const a = scoreOrganization(input());
    expect(JSON.stringify(scoreOrganization(input()))).toBe(JSON.stringify(a));
  });
});

describe("AIP evidence and hypotheses", () => {
  it("preserves and flags conflicting roster vs PY2024 AIP indicators without picking one", () => {
    const q = scoreOrganization(
      input({ roster: roster({ aip: false }), py2024: py({ AIP: present(true) }) }),
    );
    expect(q.indicators.funding).toMatchObject({
      rosterAip: false,
      py2024Aip: true,
      aipIndicatorsDiffer: true,
    });
    expect(dim(q, "financial").tier).toBe(50); // unchanged by the conflict
    expect(q.why.some((w) => w.kind === "caution" && /AIP indicators differ/.test(w.text))).toBe(
      true,
    );
  });
  it("hypotheses are labelled, cited, and never change the score", () => {
    const rich = input({
      roster: roster({ aip: true }),
      py2024: py({
        Met_QPS: present(false),
        Risk_Model: present("Two-Sided"),
        EarnSaveLoss: present(-900000),
      }),
      participantCount: 250,
    });
    const q = scoreOrganization(rich);
    expect(q.hypotheses.map((h) => h.id).sort()).toEqual([
      "financial-performance",
      "investment-planning",
      "participant-coordination",
      "quality-reporting",
    ]);
    for (const h of q.hypotheses) {
      expect(h.basis.length).toBeGreaterThan(0);
      expect(h.discoveryQuestion).toMatch(/\?/);
    }
    const plain = scoreOrganization({
      ...rich,
      participantCount: 1,
      py2024: py({
        Met_QPS: present(true),
        Risk_Model: present("Two-Sided"),
        EarnSaveLoss: present(-900000),
      }),
    });
    expect(q.numerator).toBe(plain.numerator); // hypotheses add no score
    expect(
      q.hypotheses.find((h) => h.id === "participant-coordination")?.discoveryQuestion,
    ).toContain("not a site count");
  });
  it("participant counts never drive scale", () => {
    const small = scoreOrganization(input({ participantCount: 1 }));
    const huge = scoreOrganization(input({ participantCount: 800 }));
    expect(dim(huge, "scale").tier).toBe(dim(small, "scale").tier);
  });
});

describe("real CMS fixtures end to end (actual examples)", () => {
  const read = (p: string) => new Uint8Array(readFileSync(p));
  it("A2811 (N_AB 28,757, Two-Sided, positive earned) scores from verified PY2024 evidence", async () => {
    const parsed = await parsePy2024Csv(read("fixtures/py2024/py2024.sanitized.csv"));
    const parts = await parseParticipantsCsv(
      read("fixtures/participants/participants.sanitized.csv"),
    );
    if (!parsed.ok || !parts.ok) throw new Error("parse");
    const rec = parsed.records.find((r) => r.acoId === "A2811");
    const q = qualify({
      externalId: "A2811",
      roster: rosterFactsOf("active", "enhanced", false, false, null),
      py2024Cells: rec?.cells ?? null,
      participantCells: parts.records.find((r) => r.acoId === "A2811")?.cells ?? null,
      asOf: "2026-06-15",
    });
    expect(dim(q, "scale")).toMatchObject({ status: "strong", tier: 100 });
    expect(dim(q, "financial").tier).toBe(50);
    expect(dim(q, "vbc").tier).toBe(100); // 2026 Enhanced track: two-sided risk
    expect(q.coverage).toBe(50);
    expect(q.numerator).toBe(10 * 100 + 20 * 50 + 20 * 100);
    expect(q.lowerBound).toBe(40);
    expect(q.observedFit).toBe(80);
  });
  it("every PY2024 organization scores without throwing and never exceeds 50% coverage", async () => {
    const parsed = await parsePy2024Csv(read("fixtures/py2024/py2024.sanitized.csv"));
    if (!parsed.ok) throw new Error("parse");
    for (const rec of parsed.records) {
      const q = qualify({
        externalId: rec.acoId,
        roster: rosterFactsOf("active", "enhanced", null, null, null),
        py2024Cells: rec.cells,
        asOf: "2026-06-15",
        participantCells: null,
      });
      expect(q.coverage).toBeLessThanOrEqual(50);
      expect(q.upperBound).toBeGreaterThanOrEqual(q.lowerBound);
    }
  });
});
