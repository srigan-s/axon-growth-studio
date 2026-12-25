import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EDGE_BASES, EDGE_KINDS, NETWORK_PROVIDERS } from "../domain/network/types";
import { validateEdge } from "../domain/network/validate";
import { type ClaimInput, classifyEligibility } from "../domain/people/eligibility";
import { isSyntheticAcoId, originAllowedForTarget } from "../domain/people/identity";
import { profileKey } from "../domain/people/normalize";
import { hasContactPattern, sanitizeUrl } from "../domain/people/sanitize";
import { classifySource } from "../domain/people/sources";
import {
  CLAIM_TYPES,
  ORIGINS,
  PROFESSIONAL_KINDS,
  REVIEW_STATES,
  SOURCE_KINDS,
  VERIFICATIONS,
} from "../domain/people/types";

const raw = readFileSync("fixtures/people/synthetic-v2.json", "utf8");
const fx = JSON.parse(raw);
const NOW = Date.parse(fx.asOf);

describe("synthetic people fixture", () => {
  it("only uses values that exist in the domain enumerations (validators are derived from them)", () => {
    for (const p of fx.professionals) {
      expect(PROFESSIONAL_KINDS).toContain(p.kind);
      expect(ORIGINS).toContain(p.origin);
    }
    for (const a of fx.affiliations) {
      expect(REVIEW_STATES).toContain(a.reviewState);
      for (const c of a.claims) {
        expect(CLAIM_TYPES).toContain(c.claimType);
        expect(SOURCE_KINDS).toContain(c.sourceKind);
        expect(VERIFICATIONS).toContain(c.verification);
      }
    }
    for (const e of fx.edges) {
      expect(EDGE_KINDS).toContain(e.kind);
      expect(EDGE_BASES).toContain(e.basis);
      expect(NETWORK_PROVIDERS).toContain(e.provider);
    }
  });

  it("is labelled synthetic, uses only synthetic ACO ids, and contains no contact data", () => {
    expect(fx.synthetic).toBe(true);
    expect(fx._label).toMatch(/SYNTHETIC/);
    for (const o of fx.acos) expect(isSyntheticAcoId(o.acoId)).toBe(true);
    expect(hasContactPattern(raw)).toBe(false);
    for (const p of fx.professionals) expect(p.origin).toBe("synthetic");
  });
  it("uses only fictional hosts and synthetic profile slugs", () => {
    for (const p of fx.professionals) {
      if (!p.profileUrl) continue;
      expect(profileKey(p.profileUrl)).toMatch(/^linkedin\.com\/in\/synthetic-/);
    }
    const urls = [...raw.matchAll(/https:\/\/[^"\s]+/g)].map((m) => m[0]);
    for (const u of urls) expect(sanitizeUrl(u)).not.toBeNull();
    for (const u of urls.filter((u) => !u.includes("linkedin.com")))
      expect(new URL(u).hostname).toMatch(/\.example$/);
  });
  it("runs through the production eligibility logic with the expected classes", () => {
    const sites = ["https://www.demo-aco.example/"];
    const byProf = new Map<string, string>();
    for (const a of fx.affiliations) {
      const claims: ClaimInput[] = a.claims.map((c: ClaimInput & { excerpt: string }) => {
        const src = classifySource(c.url, sites);
        return {
          claimType: c.claimType,
          sourceKind: src?.kind ?? c.sourceKind,
          verification: c.verification,
          url: c.url,
          checkedAt: Date.parse(c.checkedAt as unknown as string),
        };
      });
      const prof = fx.professionals.find((p: { id: string }) => p.id === a.professionalId);
      expect(originAllowedForTarget(prof.origin, a.acoId)).toBe(true);
      byProf.set(
        a.professionalId,
        classifyEligibility(
          {
            title: a.title,
            reviewState: a.reviewState,
            hasProfileKey: !!(prof.profileUrl && profileKey(prof.profileUrl)),
            suppressed: false,
            identityConflictUnresolved: false,
            claims,
          },
          NOW,
        ).class,
      );
    }
    expect(Object.fromEntries(byProf)).toEqual({
      "T-exec": "verified_leadership",
      "T-med": "verified_leadership",
      "T-ops": "relevant_stakeholder",
      "T-cand": "candidate",
      "T-stale": "candidate",
      "T-comp": "excluded",
    });
  });
  it("every fixture edge passes the production edge validator", () => {
    const facts = new Map<string, { workspaceId: string; origin: "synthetic"; suppressed: false }>(
      fx.professionals.map((p: { id: string }) => [
        p.id,
        { workspaceId: "w", origin: "synthetic", suppressed: false },
      ]),
    );
    for (const raw of fx.edges) {
      const e = {
        ...raw,
        ...(raw.confirmedAt ? { confirmedAt: Date.parse(raw.confirmedAt) } : {}),
      };
      expect(validateEdge(e, facts.get(e.aId), facts.get(e.bId), "w"), JSON.stringify(e)).toEqual(
        [],
      );
    }
  });
});
