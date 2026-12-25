import { describe, expect, it } from "vitest";
import { parseLead } from "../domain/sources/sixtyfour";
import { isRecent, SIGNAL_KEYS, WARMTH_SIGNALS } from "../domain/warmth";

const NOW = Date.parse("2026-06-01");
const proof = (confidence: number | null, sources = ["https://example.org/a"]) => ({
  confidence,
  sources,
});
const funding = (over: Record<string, unknown>, confidence: Record<string, unknown> = {}) => {
  const lead = parseLead(
    {
      funding: true,
      funding_date: "2026-01-10",
      hiring: false,
      ...over,
      enrichment_field_confidence: {
        funding: proof(90),
        funding_date: proof(90),
        ...confidence,
      },
    },
    NOW,
  );
  return { score: lead.score, status: lead.signals.find((s) => s.key === "funding")?.status };
};

describe("warmth", () => {
  it("adds up to 100", () => {
    expect(SIGNAL_KEYS.reduce((n, k) => n + WARMTH_SIGNALS[k].points, 0)).toBe(100);
  });

  it("counts news only with a source, a recent date and enough confidence", () => {
    expect(funding({})).toEqual({ score: 25, status: "found" });
    const unproven = { score: 0, status: "unverified" };
    expect(funding({ funding_date: "2025-01-10" })).toEqual(unproven);
    expect(funding({ funding_date: null })).toEqual(unproven);
    expect(funding({}, { funding: proof(64) })).toEqual(unproven);
    expect(funding({}, { funding_date: proof(null) })).toEqual(unproven);
    expect(
      funding({}, { funding: proof(90, []), funding_date: proof(90, ["javascript:alert(1)"]) }),
    ).toEqual(unproven);
    expect(funding({ funding: "yes" })).toEqual({ score: 0, status: "unknown" });
  });

  it("is unknown, not zero, when no timing signal could be checked", () => {
    expect(parseLead({}, NOW).score).toBeNull();
    const person = { name: "Ada Fixture", title: "Chemist", linkedin: "https://example.org/a" };
    expect(parseLead({ leads: [person] }, NOW).score).toBeNull();
    expect(parseLead({ hiring: false }, NOW).score).toBe(0);
  });

  it("rejects vague, future and malformed dates", () => {
    expect(isRecent("2026-05", NOW)).toBe(true);
    for (const d of ["2026", "2026-09-01", "2026-13-01", "last spring", null])
      expect(isRecent(d, NOW)).toBe(false);
  });
});
