import { describe, expect, it } from "vitest";
import { RESEARCH_FRESH_DAYS, researchFreshness } from "../domain/discovery/freshness";
import { selectionKeyOf } from "../domain/discovery/keys";
import {
  canDecide,
  effectiveState,
  onShortlist,
  type ReviewState,
  starDecision,
  stateAfter,
} from "../domain/discovery/review";
import {
  type Candidate,
  compareCandidates,
  passesFilters,
  selectBatch,
} from "../domain/discovery/select";
import {
  allocationOf,
  DEFAULT_STRATEGY,
  MAX_BATCH_SIZE,
  type Strategy,
  validateStrategy,
} from "../domain/discovery/strategy";
import type { QualSummary } from "../domain/qualification/assemble";

const NOW = Date.UTC(2026, 11, 10);
const DAY = 24 * 3600 * 1000;

function cand(
  id: string,
  over: Omit<Partial<Candidate>, "q"> & { q?: Partial<QualSummary> } = {},
): Candidate {
  const { q: qOver, ...rest } = over;
  const q: QualSummary = {
    observedFit: 70,
    coverage: 50,
    numerator: 35,
    lowerBound: 35,
    upperBound: 85,
    disposition: { key: "research_required", label: "Research required" },
    rankable: true,
    scale: { nAb: 60_000, tier: 100 },
    financial: "earned_payments",
    earnSaveLoss: 5_000_000,
    vbc: { baseline: true, differentiators: ["two-sided risk"] },
    aipConflict: false,
    hasPy2024: true,
    participantRecords: 100,
    ...qOver,
  };
  return {
    key: `k-${id}`,
    externalId: id,
    name: `Org ${id}`,
    rosterStatus: "active",
    states: ["TX"],
    track: "enhanced",
    q,
    research: { lastCompletedAt: null, lastAttemptAt: null, lastAttemptStatus: null },
    review: "new",
    reviewChangedAt: null,
    surfacedBefore: false,
    followUpSurfaced: false,
    ...rest,
  };
}

const S = (over: Partial<Strategy> = {}): Strategy => ({ ...DEFAULT_STRATEGY, ...over });
const ids = (r: { items: { externalId: string }[] }) => r.items.map((i) => i.externalId);

describe("acquisition strategy", () => {
  it("accepts the default and normalizes state codes", () => {
    const v = validateStrategy({ ...DEFAULT_STRATEGY, states: ["TX", "CA", "TX"] });
    expect(v.ok && v.strategy.states).toEqual(["CA", "TX"]);
  });
  it.each([
    [{ batchSize: 0 }],
    [{ batchSize: MAX_BATCH_SIZE + 1 }],
    [{ batchSize: 2.5 }],
    [{ explorationPct: 101 }],
    [{ explorationPct: -1 }],
    [{ minScaleTier: 60 }],
    [{ track: "gold" }],
    [{ states: ["texas"] }],
    [{ presetId: "other" }],
  ])("rejects invalid input %j", (bad) => {
    expect(validateStrategy({ ...DEFAULT_STRATEGY, ...bad }).ok).toBe(false);
  });
  it("splits the batch so slots always sum to its size", () => {
    expect(allocationOf({ batchSize: 10, explorationPct: 70 })).toEqual({
      exploration: 7,
      followUp: 3,
    });
    expect(allocationOf({ batchSize: 5, explorationPct: 50 })).toEqual({
      exploration: 3,
      followUp: 2,
    });
    for (const size of [1, 7, 25]) {
      for (const pct of [0, 33, 100]) {
        const a = allocationOf({ batchSize: size, explorationPct: pct });
        expect(a.exploration + a.followUp).toBe(size);
      }
    }
  });
});

describe("hard eligibility filters", () => {
  it("applies every configured criterion and never admits historical-only organizations", () => {
    const s = S({ states: ["CA"], track: "basic", minScaleTier: 75 });
    expect(passesFilters(cand("A1", { states: ["CA", "TX"], track: "basic" }), s)).toBe(true);
    expect(passesFilters(cand("A2", { states: ["TX"], track: "basic" }), s)).toBe(false);
    expect(passesFilters(cand("A3", { states: ["CA"], track: "enhanced" }), s)).toBe(false);
    expect(
      passesFilters(
        cand("A4", { states: ["CA"], track: "basic", q: { scale: { nAb: 100, tier: 25 } } }),
        s,
      ),
    ).toBe(false);
    expect(
      passesFilters(
        cand("A5", { states: ["CA"], track: "basic", rosterStatus: "historical_only" }),
        s,
      ),
    ).toBe(false);
  });
  it("the default strategy has no hard financial, VBC or scale filters (D48)", () => {
    expect(DEFAULT_STRATEGY).toMatchObject({
      minScaleTier: 0,
      requireEarnedSavings: false,
      requireDifferentiatedVbc: false,
    });
    // Zero and negative savings, no differentiator and unknown scale all pass by default.
    expect(
      passesFilters(
        cand("A1", {
          q: {
            financial: "no_positive_result",
            earnSaveLoss: -5,
            scale: { nAb: null, tier: null },
            vbc: { baseline: true, differentiators: [] },
          },
        }),
        S(),
      ),
    ).toBe(true);
  });
  it("explicit user-selected filters still apply: unknown scale fails a scale requirement; savings and VBC when set", () => {
    const strict = S({
      minScaleTier: 75,
      requireEarnedSavings: true,
      requireDifferentiatedVbc: true,
    });
    expect(passesFilters(cand("A1", { q: { scale: { nAb: null, tier: null } } }), strict)).toBe(
      false,
    );
    expect(passesFilters(cand("A1b", { q: { scale: { nAb: 14_999, tier: 50 } } }), strict)).toBe(
      false,
    );
    expect(passesFilters(cand("A1c", { q: { scale: { nAb: 15_000, tier: 100 } } }), strict)).toBe(
      true,
    );
    expect(passesFilters(cand("A2", { q: { financial: "no_positive_result" } }), strict)).toBe(
      false,
    );
    expect(
      passesFilters(cand("A3", { q: { vbc: { baseline: true, differentiators: [] } } }), strict),
    ).toBe(false);
    const open = S({
      requireEarnedSavings: false,
      requireDifferentiatedVbc: false,
      minScaleTier: 0,
    });
    expect(
      passesFilters(
        cand("A4", { q: { financial: "no_py2024_record", scale: { nAb: null, tier: null } } }),
        open,
      ),
    ).toBe(true);
  });
});

describe("deterministic ranking and selection", () => {
  it("ranks qualified accounts by fit, then coverage; research-required by coverage; then ACO ID, independent of input order", () => {
    const q = (observedFit: number, coverage: number) => ({ q: { observedFit, coverage } });
    const rows = [
      cand("A1", q(80, 70)),
      cand("A2", q(80, 90)),
      cand("A3", q(70, 100)),
      cand("A4", q(99, 60)), // research required: a high partial fit never outranks a qualified account
      cand("A5", q(40, 60)),
      cand("A6", q(90, 40)),
      cand("A7", { q: { observedFit: null, coverage: 20 } }),
    ];
    const a = selectBatch(rows, S({ batchSize: 7, explorationPct: 100 }), NOW);
    const b = selectBatch([...rows].reverse(), S({ batchSize: 7, explorationPct: 100 }), NOW);
    expect(ids(a)).toEqual(["A2", "A1", "A3", "A4", "A5", "A6", "A7"]);
    expect(ids(b)).toEqual(ids(a));
    expect(a.items.map((i) => i.rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("scale and savings never break ties; only the ACO ID does", () => {
    const rows = [
      cand("A9", { q: { observedFit: 80, coverage: 80, scale: { nAb: 90_000, tier: 100 } } }),
      cand("A8", { q: { observedFit: 80, coverage: 80, scale: { nAb: 100, tier: 0 } } }),
    ];
    expect(ids(selectBatch(rows, S({ batchSize: 2, explorationPct: 100 }), NOW))).toEqual([
      "A8",
      "A9",
    ]);
  });
  it("is a pure function: identical inputs give identical output", () => {
    const rows = Array.from({ length: 30 }, (_, i) => cand(`A${1000 + i}`));
    expect(selectBatch(rows, S(), NOW)).toEqual(selectBatch(rows, S(), NOW));
  });
  it("never exceeds the batch size and respects 70/30 allocation when both pools are full", () => {
    const news = Array.from({ length: 20 }, (_, i) => cand(`A${2000 + i}`));
    const esc = Array.from({ length: 6 }, (_, i) =>
      cand(`A${3000 + i}`, { review: "escalated", reviewChangedAt: NOW - DAY }),
    );
    const r = selectBatch([...news, ...esc], S(), NOW);
    expect(r.items).toHaveLength(10);
    expect(r.filled).toEqual({ exploration: 7, followUp: 3 });
    expect(r.redistributed).toBe(0);
    expect(r.items.slice(0, 3).every((i) => i.category === "follow_up")).toBe(true);
  });
  it("gives unfilled follow-up slots to exploration and says so", () => {
    const news = Array.from({ length: 20 }, (_, i) => cand(`A${2000 + i}`));
    const r = selectBatch(news, S(), NOW);
    expect(r.items).toHaveLength(10);
    expect(r.filled).toEqual({ exploration: 10, followUp: 0 });
    expect(r.redistributed).toBe(3);
    expect(r.notes.join(" ")).toMatch(
      /3 follow-up slots had no candidate; 3 given to new-account exploration/,
    );
  });
  it("returns fewer accounts, never fabricated ones, when too few are eligible", () => {
    const r = selectBatch([cand("A1"), cand("A2")], S(), NOW);
    expect(r.items).toHaveLength(2);
    expect(r.notes.join(" ")).toMatch(/Returned 2 of 10 requested/);
    expect(selectBatch([], S(), NOW).items).toEqual([]);
  });
  it("excludes dismissed, saved, in-progress, previously surfaced and researched accounts from exploration", () => {
    const rows = [
      cand("A1"),
      cand("A2", { review: "dismissed", reviewChangedAt: NOW }),
      cand("A3", { review: "saved" }),
      cand("A4", { surfacedBefore: true }),
      cand("A5", {
        research: {
          lastCompletedAt: NOW - 5 * DAY,
          lastAttemptAt: NOW - 5 * DAY,
          lastAttemptStatus: "completed",
        },
      }),
      cand("A6", {
        research: { lastCompletedAt: null, lastAttemptAt: NOW, lastAttemptStatus: "running" },
      }),
    ];
    expect(ids(selectBatch(rows, S({ explorationPct: 100 }), NOW))).toEqual(["A1"]);
  });
  it("still explores an account whose only research attempt failed (no success to protect)", () => {
    const r = cand("A1", {
      research: { lastCompletedAt: null, lastAttemptAt: NOW - DAY, lastAttemptStatus: "failed" },
    });
    expect(ids(selectBatch([r], S({ explorationPct: 100 }), NOW))).toEqual(["A1"]);
  });
  it("never selects a dismissed account as follow-up, even if it was escalated before", () => {
    const rows = [cand("A1", { review: "dismissed" })];
    expect(selectBatch(rows, S(), NOW).items).toEqual([]);
  });
  it("follow-up: escalated accounts needing research and saved accounts with research review due, once each", () => {
    const stale = {
      lastCompletedAt: NOW - 45 * DAY,
      lastAttemptAt: NOW - 45 * DAY,
      lastAttemptStatus: "completed" as const,
    };
    const fresh = {
      lastCompletedAt: NOW - 3 * DAY,
      lastAttemptAt: NOW - 3 * DAY,
      lastAttemptStatus: "completed" as const,
    };
    const rows = [
      cand("A1", { review: "escalated" }),
      cand("A2", { review: "escalated", research: stale }),
      cand("A3", { review: "escalated", research: fresh }),
      cand("A4", { review: "saved", research: stale }),
      cand("A5", { review: "saved" }),
      cand("A6", { review: "escalated", followUpSurfaced: true }),
    ];
    const r = selectBatch(rows, S({ explorationPct: 0, batchSize: 10 }), NOW);
    expect(ids(r).sort()).toEqual(["A1", "A2", "A4"]);
    expect(r.items.every((i) => i.category === "follow_up")).toBe(true);
  });
  it("follow-up candidates must still satisfy the strategy filters", () => {
    const rows = [cand("A1", { review: "escalated", states: ["NY"] })];
    expect(selectBatch(rows, S({ states: ["TX"], explorationPct: 0 }), NOW).items).toEqual([]);
  });
  it("rationale states only facts present in the data and never invents needs or intent", () => {
    const r = selectBatch([cand("A1")], S(), NOW).items[0];
    const text = (r?.rationale ?? []).join(" | ");
    expect(text).toMatch(/60,000 assigned beneficiaries \(PY2024\)/);
    expect(text).toMatch(/Earned \$5M in shared savings \(PY2024\)/);
    expect(text).toMatch(/Differentiated value-based care: two-sided risk/);
    expect(text).toMatch(/No agentic research yet/);
    expect(text).not.toMatch(/budget|intent|buying|need is|pain/i);
    expect(r?.unknowns).toEqual(["Need", "Implementation readiness", "Timing"]);
  });
  it("selection snapshot keeps the values at selection", () => {
    const r = selectBatch([cand("A1")], S(), NOW).items[0];
    expect(r?.snapshot).toMatchObject({
      observedFit: 70,
      coverage: 50,
      lowerBound: 35,
      nAb: 60_000,
      freshness: "never",
    });
  });
  it("compareCandidates is a strict total order on distinct ACO IDs", () => {
    expect(compareCandidates(cand("A1"), cand("A2"))).toBeLessThan(0);
    expect(compareCandidates(cand("A2"), cand("A1"))).toBeGreaterThan(0);
  });
});

describe("research freshness", () => {
  const done = (ago: number) => ({
    lastCompletedAt: NOW - ago * DAY,
    lastAttemptAt: NOW - ago * DAY,
    lastAttemptStatus: "completed" as const,
  });
  it("never, recent, review due and in progress", () => {
    expect(
      researchFreshness(
        { lastCompletedAt: null, lastAttemptAt: null, lastAttemptStatus: null },
        NOW,
      ).kind,
    ).toBe("never");
    expect(researchFreshness(done(RESEARCH_FRESH_DAYS), NOW).kind).toBe("recent");
    expect(researchFreshness(done(RESEARCH_FRESH_DAYS + 1), NOW).kind).toBe("review_due");
    expect(
      researchFreshness(
        { lastCompletedAt: null, lastAttemptAt: NOW, lastAttemptStatus: "running" },
        NOW,
      ).kind,
    ).toBe("in_progress");
  });
  it("a recent failed attempt does not refresh an older success", () => {
    const f = researchFreshness(
      { lastCompletedAt: NOW - 90 * DAY, lastAttemptAt: NOW - DAY, lastAttemptStatus: "failed" },
      NOW,
    );
    expect(f.kind).toBe("review_due");
    expect(f.ageDays).toBe(90);
    expect(f.lastAttemptNote).toBe("failed");
  });
  it("a failed attempt with no success is still never researched, and says it failed", () => {
    const f = researchFreshness(
      { lastCompletedAt: null, lastAttemptAt: NOW, lastAttemptStatus: "failed" },
      NOW,
    );
    expect(f.kind).toBe("never");
    expect(f.lastAttemptNote).toBe("failed");
  });
});

describe("review state semantics", () => {
  it("legacy shortlist rows count as saved; state rows win", () => {
    expect(effectiveState(null, true)).toBe("saved");
    expect(effectiveState(null, false)).toBe("new");
    expect(effectiveState("dismissed", true)).toBe("dismissed");
  });
  it("star toggles save or return to review; dismissed accounts are saved by an explicit star", () => {
    expect(starDecision("new")).toBe("saved");
    expect(starDecision("dismissed")).toBe("saved");
    expect(starDecision("saved")).toBe("reopened");
    expect(starDecision("escalated")).toBe("reopened");
  });
  it("only saved and escalated accounts are on the shortlist", () => {
    const states: ReviewState[] = ["new", "escalated", "saved", "dismissed"];
    expect(states.filter(onShortlist)).toEqual(["escalated", "saved"]);
  });
  it("transition rules; a dismissed account can only be reopened or explicitly saved", () => {
    expect(canDecide("new", "escalated")).toBe(true);
    expect(canDecide("dismissed", "escalated")).toBe(false);
    expect(canDecide("dismissed", "reopened")).toBe(true);
    expect(canDecide("new", "reopened")).toBe(true); // no-op
    expect(stateAfter("reopened")).toBe("new");
  });
});

describe("selection identity", () => {
  const base = {
    strategy: DEFAULT_STRATEGY,
    policyVersion: "p1",
    snapshotIds: ["s2", "s1"],
    reviewMarks: ["o1:saved:1"],
    researchMarks: ["o2:5:completed"],
  };
  it("is stable for the same inputs regardless of ordering", async () => {
    const a = await selectionKeyOf(base);
    expect(await selectionKeyOf({ ...base, snapshotIds: ["s1", "s2"] })).toBe(a);
  });
  it.each([
    [{ strategy: { ...DEFAULT_STRATEGY, batchSize: 11 } }],
    [{ policyVersion: "p2" }],
    [{ snapshotIds: ["s1", "s3"] }],
    [{ reviewMarks: ["o1:dismissed:2"] }],
    [{ researchMarks: ["o2:6:completed"] }],
  ])("changes when %j changes", async (change) => {
    expect(await selectionKeyOf({ ...base, ...change })).not.toBe(await selectionKeyOf(base));
  });
});

describe("describeStrategy", () => {
  it("builds one sentence from the configured criteria", async () => {
    const { describeStrategy, DEFAULT_STRATEGY } = await import("../domain/discovery/strategy");
    expect(
      describeStrategy({
        ...DEFAULT_STRATEGY,
        minScaleTier: 75,
        requireEarnedSavings: true,
        requireDifferentiatedVbc: true,
      }),
    ).toBe(
      "Established ACOs with 15,000+ assigned beneficiaries, earned shared savings and differentiated value-based care.",
    );
    expect(
      describeStrategy({
        ...DEFAULT_STRATEGY,
        states: ["OH", "PA"],
        track: "enhanced",
        minScaleTier: 0,
        requireEarnedSavings: true,
        requireDifferentiatedVbc: false,
      }),
    ).toBe("Established ENHANCED-track ACOs in OH, PA with earned shared savings.");
  });
});
