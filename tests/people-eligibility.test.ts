import { describe, expect, it } from "vitest";
import {
  type AffiliationInput,
  type ClaimInput,
  classifyEligibility,
  deriveRelationship,
  isCountable,
  isUsableClaim,
} from "../domain/people/eligibility";

const NOW = Date.parse("2026-12-18T00:00:00Z");
const DAY = 24 * 3600 * 1000;
const claim = (o: Partial<ClaimInput> = {}): ClaimInput => ({
  claimType: "responsibility",
  sourceKind: "first_party",
  verification: "verified",
  url: "https://aco.example/leadership",
  checkedAt: NOW - 30 * DAY,
  ...o,
});
const aff = (o: Partial<AffiliationInput> = {}): AffiliationInput => ({
  title: "ACO Executive",
  reviewState: "unreviewed",
  hasProfileKey: true,
  suppressed: false,
  identityConflictUnresolved: false,
  claims: [claim()],
  ...o,
});
const cls = (a: AffiliationInput) => classifyEligibility(a, NOW).class;

describe("every eligibility class is reachable", () => {
  it("verified_leadership: fresh first-party responsibility claim, relevant role", () => {
    expect(cls(aff())).toBe("verified_leadership");
    expect(cls(aff({ claims: [claim({ sourceKind: "official" })] }))).toBe("verified_leadership");
  });
  it("relevant_stakeholder: third-party verified role plus affiliation with a relevant function", () => {
    const a = aff({
      title: "Director of Population Health",
      claims: [
        claim({ claimType: "role", sourceKind: "third_party" }),
        claim({ claimType: "affiliation", sourceKind: "third_party" }),
      ],
    });
    expect(cls(a)).toBe("relevant_stakeholder");
  });
  it("candidate: provider-only evidence", () => {
    const a = aff({
      claims: [claim({ claimType: "role", sourceKind: "provider", verification: "not_checked" })],
    });
    expect(cls(a)).toBe("candidate");
    expect(isCountable(cls(a))).toBe(false);
  });
  it("excluded: suppressed, rejected, or a non-relevant role", () => {
    expect(cls(aff({ suppressed: true }))).toBe("excluded");
    expect(cls(aff({ reviewState: "rejected" }))).toBe("excluded");
    expect(cls(aff({ title: "Compliance Officer" }))).toBe("excluded");
  });
});

describe("no-promotion invariants (D36)", () => {
  it("a provider-sourced claim cannot be verified, whatever its label says", () => {
    const c = claim({ sourceKind: "provider", verification: "verified" });
    expect(isUsableClaim(c)).toBe(false);
    expect(cls(aff({ claims: [c] }))).toBe("candidate");
  });
  it("provider confidence and relationship text are not inputs (the type has no such field)", () => {
    const withExtras = {
      ...aff({ claims: [claim({ sourceKind: "provider", verification: "not_checked" })] }),
      providerConfidence: 1,
      relationship_to_aco: "aco_leadership",
    };
    expect(cls(withExtras)).toBe("candidate");
  });
  it("reviewer confirmation needs actor, time and an https URL", () => {
    const base = claim({
      sourceKind: "provider",
      verification: "reviewer_confirmed",
      claimType: "role",
    });
    expect(isUsableClaim(base)).toBe(false);
    expect(isUsableClaim({ ...base, confirmedBy: "u1" })).toBe(false);
    expect(
      isUsableClaim({ ...base, confirmedBy: "u1", confirmedAt: NOW, url: "http://x.example" }),
    ).toBe(false);
    expect(isUsableClaim({ ...base, confirmedBy: "u1", confirmedAt: NOW })).toBe(true);
  });
  it("a reviewer-confirmed LinkedIn claim can reach stakeholder but never verified_leadership", () => {
    const a = aff({
      title: "Director of Performance and Analytics",
      claims: [
        claim({
          claimType: "role",
          sourceKind: "provider",
          verification: "reviewer_confirmed",
          confirmedBy: "u1",
          confirmedAt: NOW,
        }),
        claim({
          claimType: "affiliation",
          sourceKind: "provider",
          verification: "reviewer_confirmed",
          confirmedBy: "u1",
          confirmedAt: NOW,
        }),
      ],
    });
    expect(cls(a)).toBe("relevant_stakeholder");
  });
  it("stale evidence alone establishes neither leadership nor stakeholder status (D36c)", () => {
    const stale = claim({ checkedAt: NOW - 400 * DAY });
    for (const title of ["Chief Operating Officer", "President"]) {
      const r = classifyEligibility(aff({ title, claims: [stale] }), NOW);
      expect(r.class).toBe("candidate");
      expect(r.reasons).toEqual(["evidence_stale_reverification_required"]);
    }
  });
  it("re-verification restores eligibility; stale history stays attached", () => {
    const stale = claim({ checkedAt: NOW - 400 * DAY });
    const fresh = claim({ checkedAt: NOW - 5 * DAY });
    expect(cls(aff({ title: "Chief Operating Officer", claims: [stale, fresh] }))).toBe(
      "verified_leadership",
    );
  });
  it("stale third-party evidence cannot make a stakeholder either", () => {
    const old = (o: Partial<ClaimInput>) =>
      claim({ sourceKind: "third_party", checkedAt: NOW - 400 * DAY, ...o });
    const a = aff({
      title: "Director of Population Health",
      claims: [old({ claimType: "role" }), old({ claimType: "affiliation" })],
    });
    expect(cls(a)).toBe("candidate");
  });
  it("an unresolved identity conflict caps the person at candidate until a reviewer resolves it", () => {
    expect(cls(aff({ identityConflictUnresolved: true }))).toBe("candidate");
  });
  it("a role claim alone (no responsibility or affiliation) never establishes leadership", () => {
    expect(cls(aff({ claims: [claim({ claimType: "role" })] }))).toBe("candidate");
  });
  it("relationship is derived from claims and defaults to unclear", () => {
    expect(deriveRelationship([], NOW, { requireFresh: true })).toBe("unclear");
    expect(
      deriveRelationship([claim({ sourceKind: "provider", verification: "verified" })], NOW, {
        requireFresh: false,
      }),
    ).toBe("unclear");
    expect(deriveRelationship([claim()], NOW, { requireFresh: true })).toBe("aco_leadership");
    expect(
      deriveRelationship([claim({ claimType: "affiliation" })], NOW, { requireFresh: true }),
    ).toBe("aco_employee");
    expect(
      deriveRelationship([claim({ claimType: "affiliation", sourceKind: "third_party" })], NOW, {
        requireFresh: true,
      }),
    ).toBe("affiliated");
  });
  it("introduction paths have no input into eligibility (the classifier signature takes only the affiliation)", () => {
    expect(classifyEligibility.length).toBe(2);
  });
});
