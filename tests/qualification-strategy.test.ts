import { describe, expect, it } from "vitest";
import { filterAndSortByQualification, summarize } from "../domain/qualification/assemble";
import {
  activeTotal,
  cloneSettings,
  DEFAULT_ACTIVE_STRATEGY,
  DEFAULT_POLICY_KEY,
  DEFAULT_SETTINGS,
  effectiveWeights,
  policyKeyOf,
  type StrategySettings,
  validateSettings,
} from "../domain/qualification/config";
import { classifyFact } from "../domain/qualification/evidence";
import {
  compareQualification,
  computeFit,
  dispositionFor,
  scoreOrganization,
} from "../domain/qualification/score";
import type { QualificationInput } from "../domain/qualification/types";
import type { ResearchEvidence } from "../domain/research/types";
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
      N_AB: present(20_000),
      EarnSaveLoss: present(1_000_000),
      Risk_Model: present("Two-Sided"),
      ...o,
    }),
  );
const NOW = "2026-12-10T03:00:00.000Z";
type Fact = ResearchEvidence["facts"][number];
const fact = (over: Partial<Fact> = {}): Fact => ({
  id: "f1",
  topic: "need",
  signal: "workforce_or_capacity",
  attribution: "direct",
  statement: "s",
  evidenceDate: "2026-09",
  domain: "example.org",
  group: "example",
  url: "https://www.example.org/a",
  ...over,
});
const evidence = (...facts: Fact[]): ResearchEvidence => ({
  runId: "r1",
  completedAt: NOW,
  eligibleKey: facts.map((f) => f.id).join(","),
  facts,
});
const input = (over: Partial<QualificationInput> = {}): QualificationInput => ({
  externalId: "A9001",
  roster: roster(),
  py2024: py(),
  participantCount: 10,
  asOf: over.research?.completedAt?.slice(0, 10) ?? "2026-06-15",
  ...over,
});
const settings = (over: Partial<StrategySettings> = {}): StrategySettings => ({
  ...cloneSettings(DEFAULT_SETTINGS),
  ...over,
});
const strat = (s: StrategySettings, revision = 1) => ({
  revision,
  settings: s,
  policyKey: "test",
});
const dim = (q: ReturnType<typeof scoreOrganization>, k: string) =>
  q.dimensions.find((d) => d.key === k) as ReturnType<
    typeof scoreOrganization
  >["dimensions"][number];

describe("strategy validation (backend rules, no silent redistribution)", () => {
  it("accepts the default distribution of 25/20/20/15/10/10", () => {
    const v = validateSettings(DEFAULT_SETTINGS);
    expect(v.ok).toBe(true);
    expect(activeTotal(DEFAULT_SETTINGS)).toBe(100);
  });
  it("rejects totals other than exactly 100 and says so", () => {
    for (const bump of [-1, 1]) {
      const s = settings({ need: { enabled: true, weight: 25 + bump } });
      const v = validateSettings(s);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.errors.join(" ")).toMatch(/total exactly 100/);
    }
  });
  it("rejects non-integer, negative, oversized and malformed weights and unknown dimensions", () => {
    expect(validateSettings(settings({ need: { enabled: true, weight: 24.5 } })).ok).toBe(false);
    expect(validateSettings(settings({ need: { enabled: true, weight: -5 } })).ok).toBe(false);
    expect(validateSettings(settings({ need: { enabled: true, weight: 101 } })).ok).toBe(false);
    expect(validateSettings({ ...DEFAULT_SETTINGS, custom: { enabled: true, weight: 0 } }).ok).toBe(
      false,
    );
    expect(validateSettings({ need: DEFAULT_SETTINGS.need }).ok).toBe(false);
    expect(validateSettings(null).ok).toBe(false);
  });
  it("rejects an all-disabled strategy and an enabled dimension with weight 0", () => {
    const off = Object.fromEntries(
      Object.entries(DEFAULT_SETTINGS).map(([k, d]) => [k, { enabled: false, weight: d.weight }]),
    ) as StrategySettings;
    const none = validateSettings(off);
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.errors.join(" ")).toMatch(/at least one dimension/);
    const zero = validateSettings(
      settings({
        need: { enabled: true, weight: 0 },
        financial: { enabled: true, weight: 45 },
      }),
    );
    expect(zero.ok).toBe(false);
  });
  it("a disabled dimension keeps its configured weight and does not count toward the total", () => {
    const s = settings({
      need: { enabled: false, weight: 25 },
      financial: { enabled: true, weight: 30 },
      vbc: { enabled: true, weight: 25 },
      readiness: { enabled: true, weight: 15 },
      scale: { enabled: true, weight: 15 },
      timing: { enabled: true, weight: 15 },
    });
    const v = validateSettings(s);
    expect(v.ok).toBe(true);
    expect(effectiveWeights(s).need).toBe(0);
    expect(s.need.weight).toBe(25);
  });
});

describe("policy identity (semantics, not revision)", () => {
  it("the precomputed default key matches the computed one", async () => {
    expect(await policyKeyOf(DEFAULT_SETTINGS)).toBe(DEFAULT_POLICY_KEY);
    expect(DEFAULT_ACTIVE_STRATEGY).toMatchObject({ revision: 0, policyKey: DEFAULT_POLICY_KEY });
  });
  it("is stable for equal settings and changes with a weight or an enabled state", async () => {
    const a = await policyKeyOf(settings());
    expect(a).toBe(DEFAULT_POLICY_KEY);
    const w = await policyKeyOf(
      settings({
        need: { enabled: true, weight: 30 },
        timing: { enabled: true, weight: 5 },
      }),
    );
    const e = await policyKeyOf(settings({ timing: { enabled: false, weight: 10 } }));
    expect(new Set([a, w, e]).size).toBe(3);
  });
  it("a disabled dimension's retained weight still distinguishes the identity", async () => {
    const base = settings({ timing: { enabled: false, weight: 10 } });
    const other = settings({ timing: { enabled: false, weight: 9 } });
    expect(await policyKeyOf(base)).not.toBe(await policyKeyOf(other));
  });
});

describe("scoring under a strategy", () => {
  it("default strategy keeps the default weights (25/20/20/15/10/10)", () => {
    const q = scoreOrganization(input());
    expect(q.dimensions.map((d) => d.weight)).toEqual([25, 20, 20, 15, 10, 10]);
    expect(q.policyVersion).toBe(DEFAULT_POLICY_KEY);
    expect(q.strategyRevision).toBe(0);
  });
  it("disabled dimensions contribute to neither fit nor coverage and are not Unknown", () => {
    const s = settings({
      scale: { enabled: false, weight: 10 },
      timing: { enabled: true, weight: 20 },
    });
    const q = scoreOrganization(input(), strat(s));
    const scale = dim(q, "scale");
    expect(scale).toMatchObject({
      enabled: false,
      weight: 0,
      configuredWeight: 10,
      status: null,
      tier: null,
    });
    expect(scale.unknownReason).toMatch(/Turned off/);
    // Known: financial 20 (moderate), vbc 20 (strong). Scale is off (not counted); timing is unknown.
    expect(q.coverage).toBe(40);
    expect(q.numerator).toBe(20 * 50 + 20 * 100);
    expect(q.observedFit).toBe(75);
  });
  it("changing weights changes fit and keeps the same evidence", () => {
    const heavyFinancial = settings({
      financial: { enabled: true, weight: 40 },
      need: { enabled: true, weight: 5 },
    });
    const a = scoreOrganization(input());
    const b = scoreOrganization(input(), strat(heavyFinancial));
    expect(b.observedFit).not.toBe(a.observedFit);
    expect(dim(b, "financial").status).toBe(dim(a, "financial").status);
  });
  it("a single enabled dimension carries the whole score", () => {
    const only = Object.fromEntries(
      Object.entries(DEFAULT_SETTINGS).map(([k, d]) => [
        k,
        k === "scale" ? { enabled: true, weight: 100 } : { enabled: false, weight: d.weight },
      ]),
    ) as StrategySettings;
    expect(validateSettings(only).ok).toBe(true);
    const q = scoreOrganization(input({ py2024: py({ N_AB: present(10_000) }) }), strat(only));
    expect(q).toMatchObject({ coverage: 100, observedFit: 50 });
    expect(q.disposition.key).toBe("review");
  });
});

describe("Unknown versus Not met", () => {
  it("Not met counts as known coverage at score 0; Unknown is excluded", () => {
    const notMet = scoreOrganization(input({ py2024: py({ N_AB: present(4_999) }) }));
    expect(dim(notMet, "scale")).toMatchObject({ status: "not_met", tier: 0 });
    const unknown = scoreOrganization(
      input({ py2024: py({ N_AB: { state: "suppressed", raw: "*" } as Cell }) }),
    );
    expect(dim(unknown, "scale")).toMatchObject({ status: null, tier: null });
    expect(notMet.coverage - unknown.coverage).toBe(10);
    expect(notMet.numerator).toBe(unknown.numerator); // a zero contributes nothing to the numerator
  });
  it("research that finds nothing leaves need, readiness and timing Unknown, never Not met", () => {
    const q = scoreOrganization(input({ research: evidence() }));
    for (const k of ["need", "readiness", "timing"]) {
      expect(dim(q, k)).toMatchObject({ status: null, tier: null });
      expect(dim(q, k).unknownReason).toMatch(/not Not met/);
    }
  });
});

describe("financial Strong is reachable only from direct, recent, verified organizational evidence", () => {
  const fin = (over: Partial<Fact> = {}) =>
    fact({
      id: "fin",
      topic: "financial",
      signal: "funding_or_investment",
      evidenceDate: "2026-08",
      ...over,
    });
  const score = (f: Fact, py2024 = py()) =>
    dim(scoreOrganization(input({ py2024, research: evidence(f) })), "financial");
  it("direct funding_or_investment dated within 12 months is Strong and outranks CMS", () => {
    const negative = py({ EarnSaveLoss: present(-100) });
    expect(dim(scoreOrganization(input({ py2024: negative })), "financial").status).toBe("not_met");
    const d = score(fin(), negative);
    expect(d).toMatchObject({ status: "strong", tier: 100 });
    expect(d.notes.join(" ")).toMatch(/CMS context retained/);
    expect(score(fin(), py({ EarnSaveLoss: missing() })).status).toBe("strong"); // no CMS evidence needed
  });
  it("generic, participant, stale, undated, unlabelled or off-topic evidence does not make it Strong", () => {
    expect(score(fin({ attribution: "participant" })).status).toBe("moderate"); // falls back to CMS savings
    expect(score(fin({ evidenceDate: "2024-01" })).status).toBe("moderate");
    expect(score(fin({ evidenceDate: null })).status).toBe("moderate");
    expect(score(fin({ signal: "other" })).status).toBe("moderate");
    expect(score(fin({ signal: null })).status).toBe("moderate");
    expect(score(fin({ topic: "context" })).status).toBe("moderate");
    expect(score(fin({ signal: "new_initiative" })).status).toBe("moderate");
  });
  it("positive CMS savings stays Moderate and missing evidence stays Unknown", () => {
    expect(dim(scoreOrganization(input()), "financial").status).toBe("moderate");
    expect(dim(scoreOrganization(input({ py2024: null })), "financial").status).toBeNull();
  });
});

describe("need, readiness and timing: content, not attribution alone, makes Strong", () => {
  const run = Date.parse(NOW);
  it("direct attribution with a non-qualifying signal is not Strong", () => {
    expect(classifyFact("need", fact({ signal: "technology_initiative" }), run)).toBeNull();
    expect(classifyFact("need", fact({ signal: null }), run)).toBeNull();
    expect(classifyFact("need", fact({ signal: "other" }), run)).toBeNull();
  });
  it("direct plus the qualifying signal is Strong; participant evidence is Moderate at most", () => {
    expect(classifyFact("need", fact(), run)).toBe("strong");
    expect(classifyFact("need", fact({ attribution: "participant" }), run)).toBe("moderate");
    expect(classifyFact("need", fact({ signal: "risk_or_contract_change" }), run)).toBe("moderate");
    expect(
      classifyFact("readiness", fact({ topic: "readiness", signal: "technology_initiative" }), run),
    ).toBe("strong");
    expect(
      classifyFact("readiness", fact({ topic: "readiness", signal: "new_initiative" }), run),
    ).toBe("moderate");
    expect(
      classifyFact(
        "readiness",
        fact({ topic: "readiness", signal: "technology_initiative", attribution: "participant" }),
        run,
      ),
    ).toBe("moderate");
  });
  it("timing: recent direct adoption event is Strong, an indirect recent event Moderate, stale or undated none", () => {
    const t = (over: Partial<Fact>) =>
      classifyFact("timing", fact({ topic: "timing", ...over }), run);
    expect(t({ signal: "technology_initiative" })).toBe("strong");
    expect(t({ signal: "leadership_change" })).toBe("moderate");
    expect(t({ signal: "technology_initiative", attribution: "participant" })).toBe("moderate");
    // The run is 2026-12-10: dates on or before 2025-12-10 are more than 12 months old.
    expect(t({ signal: "new_initiative", evidenceDate: "2025-12-11" })).toBe("strong");
    expect(t({ signal: "new_initiative", evidenceDate: "2026-01" })).toBe("strong");
    expect(t({ signal: "new_initiative", evidenceDate: "2025-12-10" })).toBeNull();
    expect(t({ signal: "new_initiative", evidenceDate: "2025-12" })).toBeNull();
    expect(t({ signal: "new_initiative", evidenceDate: null })).toBeNull();
    expect(t({ signal: "other" })).toBeNull();
  });
  it("a fact with no attribution (historical data) is never read under the stronger semantics", () => {
    const legacy = { ...fact(), attribution: undefined } as unknown as Fact;
    expect(classifyFact("need", legacy, run)).toBeNull();
    const q = scoreOrganization(input({ research: evidence(legacy) }));
    expect(dim(q, "need").tier).toBeNull();
  });
  it("Strong outranks Moderate when both exist; source count changes nothing", () => {
    const q = scoreOrganization(
      input({
        research: evidence(
          fact({ id: "a", attribution: "participant" }),
          fact({ id: "b" }),
          fact({ id: "c", group: "other" }),
        ),
      }),
    );
    expect(dim(q, "need")).toMatchObject({ status: "strong", tier: 100 });
  });
});

describe("exact 30 / 70 / 75 boundaries and zero coverage", () => {
  const withWeights = (w: Record<string, number>): StrategySettings => {
    const out = cloneSettings(DEFAULT_SETTINGS);
    for (const k of Object.keys(out) as (keyof StrategySettings)[]) {
      out[k] =
        w[k] === undefined
          ? { enabled: false, weight: out[k].weight }
          : { enabled: true, weight: w[k] };
    }
    expect(validateSettings(out).ok).toBe(true);
    return out;
  };
  const noPy = input({ py2024: null }); // only VBC (Enhanced track) is known from CMS
  it("observed fit is hidden at coverage 29 and shown at 30", () => {
    const at29 = scoreOrganization(
      noPy,
      strat(withWeights({ vbc: 29, financial: 20, scale: 21, need: 15, readiness: 10, timing: 5 })),
    );
    expect(at29).toMatchObject({ coverage: 29, observedFit: null });
    const at30 = scoreOrganization(
      noPy,
      strat(withWeights({ vbc: 30, financial: 20, scale: 20, need: 15, readiness: 10, timing: 5 })),
    );
    expect(at30).toMatchObject({ coverage: 30, observedFit: 100 });
  });
  it("coverage 70 qualifies and 69 is Research required, end to end", () => {
    const at70 = scoreOrganization(
      input(),
      strat(
        withWeights({ need: 10, financial: 20, vbc: 20, readiness: 10, scale: 30, timing: 10 }),
      ),
    );
    expect(at70.coverage).toBe(70);
    expect(at70.disposition.key).toBe("priority"); // 6000 / 70 = 86
    const at69 = scoreOrganization(
      input(),
      strat(
        withWeights({ need: 11, financial: 20, vbc: 19, readiness: 10, scale: 30, timing: 10 }),
      ),
    );
    expect(at69.coverage).toBe(69);
    expect(at69.disposition.key).toBe("research_required");
  });
  it("fit 75 is Priority and 74 is Review, end to end (financial Moderate, VBC Strong)", () => {
    const at75 = scoreOrganization(input(), strat(withWeights({ financial: 50, vbc: 50 })));
    expect(at75).toMatchObject({ coverage: 100, observedFit: 75 });
    expect(at75.disposition.key).toBe("priority");
    const at74 = scoreOrganization(input(), strat(withWeights({ financial: 52, vbc: 48 })));
    expect(at74).toMatchObject({ coverage: 100, observedFit: 74 });
    expect(at74.disposition.key).toBe("review");
  });
  it("integer cutoffs agree with the displayed boundary", () => {
    const d = (coverage: number, numerator: number) =>
      dispositionFor({ rosterStatus: "active", coverage, numerator }).key;
    expect(d(70, 5250)).toBe("priority");
    expect(d(70, 5249)).toBe("review");
    expect(d(69, 6900)).toBe("research_required");
    expect(d(100, 7500)).toBe("priority");
    expect(d(100, 7499)).toBe("review");
  });
  it("zero coverage has no fit and is Research required", () => {
    const none = scoreOrganization(input({ py2024: null, roster: roster({ track: "basic" }) }));
    expect(none).toMatchObject({ coverage: 0, observedFit: null });
    expect(none.disposition.key).toBe("research_required");
    expect(computeFit([{ weight: 0, tier: null }]).observedFit).toBeNull();
  });
  it("round-half-up is deterministic on integers", () => {
    const fitOf = (a: [number, number], b: [number, number]) =>
      computeFit([
        { weight: a[0], tier: a[1] },
        { weight: b[0], tier: b[1] },
      ]).observedFit;
    expect(fitOf([2, 50], [1, 100])).toBe(67); // 200 / 3 = 66.67
    expect(fitOf([1, 50], [1, 0])).toBe(25);
    expect(fitOf([8, 50], [1, 100])).toBe(56); // 500 / 9 = 55.56
    expect(fitOf([2, 50], [2, 0])).toBe(25);
    expect(fitOf([1, 100], [3, 0])).toBe(25);
    expect(fitOf([3, 50], [5, 100])).toBe(81); // 650 / 8 = 81.25
    expect(fitOf([3, 100], [5, 0])).toBe(38); // 37.5 rounds half up
  });
});

describe("one ranking for every consumer", () => {
  const q = (coverage: number, observedFit: number | null, rankable = true) => ({
    coverage,
    observedFit,
    rankable,
  });
  it("qualified by fit, then coverage; research-required by coverage; historical last; ID last", () => {
    const rows = [
      { externalId: "A5", q: q(100, 70) },
      { externalId: "A1", q: q(90, 80) },
      { externalId: "A2", q: q(70, 80) },
      { externalId: "A6", q: q(60, 99) },
      { externalId: "A7", q: q(60, 99) },
      { externalId: "A8", q: q(40, 99) },
      { externalId: "A9", q: q(100, 100, false) },
      { externalId: "A3", q: q(70, 80) },
    ];
    const sorted = [...rows].sort(compareQualification).map((r) => r.externalId);
    expect(sorted).toEqual(["A1", "A2", "A3", "A5", "A6", "A7", "A8", "A9"]);
    expect(
      [...rows]
        .reverse()
        .sort(compareQualification)
        .map((r) => r.externalId),
    ).toEqual(sorted);
  });
  it("the directory summary, disposition and ordering come from the same scoring result", () => {
    const orgs = ["A1", "A2", "A3"].map((id, i) => {
      const qual = scoreOrganization(
        input({
          externalId: id,
          py2024: py({ N_AB: present(2_000 + i * 9_000) }),
          research: i === 0 ? evidence(fact({ id: "x" })) : null,
        }),
      );
      return { externalId: id, name: id, q: summarize(qual, null), qual };
    });
    for (const o of orgs) {
      expect(o.q.disposition.key).toBe(o.qual.disposition.key);
      expect(o.q.coverage).toBe(o.qual.coverage);
      expect(o.q.observedFit).toBe(o.qual.observedFit);
    }
    const viaDirectory = filterAndSortByQualification(orgs, {}).map((r) => r.externalId);
    const viaComparator = [...orgs].sort(compareQualification as never).map((r) => r.externalId);
    expect(viaDirectory).toEqual(viaComparator);
  });
});
