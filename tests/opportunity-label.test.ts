import { describe, expect, it } from "vitest";
import { opportunityEvidenceLabel } from "../app/_lib/labels";

describe("opportunityEvidenceLabel", () => {
  it("never calls an unsupported capability a hypothesis; it says no verified evidence", () => {
    const text = opportunityEvidenceLabel({ supported: 0, indicative: 0, contextOnly: 0 });
    expect(text).toBe("No verified capability evidence");
    expect(text.toLowerCase()).not.toContain("hypothesis");
  });
  it("keeps indicative and context-only evidence distinct from verified evidence", () => {
    expect(opportunityEvidenceLabel({ supported: 0, indicative: 3, contextOnly: 1 })).toBe(
      "No verified capability evidence · 3 indicative (CMS data) · 1 context only",
    );
  });
  it("reports verified evidence when an eligible fact supports the capability", () => {
    expect(opportunityEvidenceLabel({ supported: 2, indicative: 1, contextOnly: 0 })).toBe(
      "2 with verified evidence · 1 indicative (CMS data)",
    );
  });
});
