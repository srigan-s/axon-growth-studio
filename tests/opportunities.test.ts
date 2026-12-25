import { describe, expect, it } from "vitest";
import { matchOpportunities, unmatchedCapabilities } from "../domain/opportunities/match";
import { BEACON_REGISTRY } from "../domain/opportunities/registry";
import type { Finding } from "../domain/research/types";

const finding = (id: string, statement: string): Finding => ({
  id,
  kind: "fact",
  topic: "readiness",
  signal: null,
  statement,
  evidenceDate: "2026-06",
  confidence: "high",
  sources: [{ url: "https://example.org/a", title: "t", retrievedAt: "2026-12-10", excerpt: "x" }],
});
const q = (ids: string[]) => ({
  hypotheses: ids.map((id) => ({ id, title: id, discoveryQuestion: "q", basis: [] })),
  indicators: {} as never,
});

describe("capability registry", () => {
  it("is versioned, sourced with retrieval dates, and does not claim unsupported products", () => {
    expect(BEACON_REGISTRY.version).toMatch(/^beacon-\d{4}-\d{2}-\d{2}$/);
    expect(BEACON_REGISTRY.sources.length).toBeGreaterThanOrEqual(2);
    for (const s of BEACON_REGISTRY.sources) expect(s.retrievedAt).toBe("2026-12-10");
    const names = BEACON_REGISTRY.capabilities.map((c) => c.id);
    expect(names).toEqual([
      "annual_wellness_visits",
      "quality_gap_closure",
      "risk_adjustment_coding",
      "transition_of_care",
      "referral_management",
      "prior_authorization",
      "fax_filing",
      "pre_charting",
    ]);
    expect(JSON.stringify(BEACON_REGISTRY.capabilities)).not.toMatch(
      /data warehouse|payer product|ROI of/i,
    );
    for (const c of BEACON_REGISTRY.capabilities) {
      expect(c.namedOn.length).toBeGreaterThan(0);
      expect(c.businessValue).not.toMatch(/\d+\s?%|\$\d/);
    }
  });
});

describe("opportunity matching", () => {
  it("an eligible fact makes a capability 'supported'; ineligible related evidence is context only", () => {
    const cards = matchOpportunities(BEACON_REGISTRY, {
      qualification: q([]),
      participantCount: null,
      findings: [
        {
          finding: finding(
            "f1",
            "The ACO runs a transition of care program for discharged patients.",
          ),
          attribution: "direct",
          eligible: true,
        },
        {
          finding: finding("f2", "The parent system expanded its referral network."),
          attribution: "parent_affiliate",
          eligible: false,
        },
      ],
    });
    const byId = Object.fromEntries(cards.map((c) => [c.capabilityId, c]));
    expect(byId.transition_of_care?.strength).toBe("supported");
    expect(byId.referral_management?.strength).toBe("context_only");
    expect(byId.referral_management?.confirmed).toHaveLength(0);
    expect(cards[0]?.capabilityId).toBe("transition_of_care");
  });
  it("CMS triggers are 'indicative' and never claim a confirmed need", () => {
    const cards = matchOpportunities(BEACON_REGISTRY, {
      qualification: q(["quality-reporting"]),
      participantCount: null,
      findings: [],
    });
    expect(cards.map((c) => c.capabilityId)).toEqual(["quality_gap_closure"]);
    expect(cards[0]?.strength).toBe("indicative");
    expect(cards[0]?.hypothetical.join(" ")).toMatch(/not established/);
    expect(cards[0]?.unknowns.join(" ")).toMatch(/inference/);
  });
  it("capabilities without evidence are listed as unmatched, not invented", () => {
    const cards = matchOpportunities(BEACON_REGISTRY, {
      qualification: q([]),
      participantCount: null,
      findings: [],
    });
    expect(cards).toHaveLength(0);
    expect(unmatchedCapabilities(BEACON_REGISTRY, cards)).toHaveLength(8);
  });
});
