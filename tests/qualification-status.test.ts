import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../domain/qualification/config";
import { DIMENSION_LABELS, DIMENSION_ORDER } from "../domain/qualification/policy";
import { scoreOrganization } from "../domain/qualification/score";
import { DIMENSION_CRITERIA, DIMENSION_SUMMARY, statusLabel } from "../domain/qualification/status";

describe("dimension status labels (M4.1b)", () => {
  it("keeps Disabled, Unknown, Not met, Moderate and Strong distinct", () => {
    const labels = [
      statusLabel({ enabled: false, status: null }),
      statusLabel({ enabled: true, status: null }),
      statusLabel({ enabled: true, status: "not_met" }),
      statusLabel({ enabled: true, status: "moderate" }),
      statusLabel({ enabled: true, status: "strong" }),
    ];
    expect(labels).toEqual(["Disabled", "Unknown", "Not met", "Moderate", "Strong"]);
  });

  it("labels a scored organization's disabled dimension Disabled and an unevidenced one Unknown", () => {
    const settings = { ...DEFAULT_SETTINGS, financial: { enabled: false, weight: 20 } };
    const q = scoreOrganization(
      {
        externalId: "A0001",
        roster: {
          status: "active",
          track: "basic",
          aip: null,
          pss: null,
          advPay: null,
          aim: null,
          pcFlex: null,
        },
        py2024: null,
        participantCount: null,
        asOf: "2026-06-15",
      },
      { revision: 1, settings, policyKey: "test" },
    );
    const by = Object.fromEntries(q.dimensions.map((d) => [d.key, statusLabel(d)]));
    expect(by.financial).toBe("Disabled");
    expect(by.need).toBe("Unknown");
    const fin = q.dimensions.find((d) => d.key === "financial");
    expect(fin?.configuredWeight).toBe(20);
    expect(fin?.weight).toBe(0);
  });

  it("has a summary and full criteria for every dimension the editor shows", () => {
    for (const k of DIMENSION_ORDER) {
      expect(DIMENSION_LABELS[k]).toBeTruthy();
      expect(DIMENSION_SUMMARY[k]).toBeTruthy();
      const c = DIMENSION_CRITERIA[k];
      expect([c.strong, c.moderate, c.notMet, c.unknown].every((t) => t.length > 0)).toBe(true);
    }
  });
});
