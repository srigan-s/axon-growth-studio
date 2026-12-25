import { describe, expect, it } from "vitest";
import {
  type ExistingPerson,
  isSuppressed,
  isSyntheticAcoId,
  namesCompatible,
  originAllowedForTarget,
  resolveIdentity,
  suppressionKeys,
} from "../domain/people/identity";
import { normalizeName } from "../domain/people/normalize";

const person = (
  o: Partial<ExistingPerson> & { id: string; displayName: string },
): ExistingPerson => ({
  workspaceId: "w1",
  normalizedName: normalizeName(o.displayName),
  origin: "provider",
  targetOrganizationIds: [],
  ...o,
});
const cand = (displayName: string, extra: Record<string, unknown> = {}) => ({
  workspaceId: "w1",
  displayName,
  targetOrganizationId: "aco1",
  origin: "provider" as const,
  ...extra,
});

describe("namesCompatible", () => {
  it("accepts equal, alias and initial given names; rejects everything else", () => {
    expect(namesCompatible("Jane Roe", "Dr. Jane Q. Roe, MD")).toBe(true);
    expect(namesCompatible("Michael (Mike) Barbati", "Mike Barbati")).toBe(true);
    expect(namesCompatible("J. Roe", "Jane Roe")).toBe(true);
    expect(namesCompatible("Jane Roe", "John Roe")).toBe(false);
    expect(namesCompatible("Jane Roe", "Jane Poe")).toBe(false);
    expect(namesCompatible("Roe", "Jane Roe")).toBe(false);
  });
});

describe("resolveIdentity", () => {
  const holder = person({
    id: "p1",
    displayName: "Jane Roe",
    profileKey: "linkedin.com/in/jane-roe",
  });
  it("merges on exact profile key with compatible names", () => {
    expect(
      resolveIdentity(cand("Dr. Jane Roe", { profileKey: holder.profileKey }), [holder]),
    ).toEqual({
      action: "merge",
      personId: "p1",
      by: "profile_key",
    });
  });
  it("never merges a profile-key match with incompatible names; flags the conflict", () => {
    expect(resolveIdentity(cand("Bob Smith", { profileKey: holder.profileKey }), [holder])).toEqual(
      {
        action: "create",
        reason: "profile_key_name_conflict",
        conflictOf: "p1",
      },
    );
  });
  it("never merges on name alone across organizations", () => {
    const other = person({ id: "p2", displayName: "Jane Roe", targetOrganizationIds: ["aco2"] });
    expect(resolveIdentity(cand("Jane Roe"), [other])).toEqual({
      action: "create",
      reason: "no_match",
    });
  });
  it("merges the same name when the person already has an affiliation to the same target ACO", () => {
    const same = person({ id: "p3", displayName: "Jane Roe", targetOrganizationIds: ["aco1"] });
    expect(resolveIdentity(cand("Jane Roe"), [same])).toMatchObject({
      action: "merge",
      personId: "p3",
    });
  });
  it("keeps two same-name people apart when their profile keys differ", () => {
    const a = person({
      id: "p4",
      displayName: "Jane Roe",
      profileKey: "linkedin.com/in/a",
      targetOrganizationIds: ["aco1"],
    });
    expect(resolveIdentity(cand("Jane Roe", { profileKey: "linkedin.com/in/b" }), [a]).action).toBe(
      "create",
    );
  });
  it("ignores other workspaces, suppressed people, and never merges synthetic with real", () => {
    const base = {
      displayName: "Jane Roe",
      profileKey: "linkedin.com/in/jane-roe",
      targetOrganizationIds: ["aco1"],
    };
    const c = cand("Jane Roe", { profileKey: "linkedin.com/in/jane-roe" });
    expect(resolveIdentity(c, [person({ id: "x", workspaceId: "w2", ...base })]).action).toBe(
      "create",
    );
    expect(resolveIdentity(c, [person({ id: "y", suppressed: true, ...base })]).action).toBe(
      "create",
    );
    expect(resolveIdentity(c, [person({ id: "z", origin: "synthetic", ...base })]).action).toBe(
      "create",
    );
    expect(
      resolveIdentity({ ...c, origin: "synthetic" }, [person({ id: "q", ...base })]).action,
    ).toBe("create");
  });
});

describe("synthetic isolation", () => {
  it("recognizes synthetic ACO ids and never real CMS ids", () => {
    expect(isSyntheticAcoId("SYN-ACO-001")).toBe(true);
    expect(isSyntheticAcoId("A1033")).toBe(false);
  });
  it("allows synthetic origin only on synthetic ACOs and forbids real origin on them", () => {
    expect(originAllowedForTarget("synthetic", "SYN-ACO-001")).toBe(true);
    expect(originAllowedForTarget("synthetic", "A1033")).toBe(false);
    expect(originAllowedForTarget("provider", "SYN-ACO-001")).toBe(false);
    expect(originAllowedForTarget("manual", "A1033")).toBe(true);
  });
});

describe("suppression keys", () => {
  it("hashes profile and name+employer keys deterministically and matches variants", async () => {
    const a = await suppressionKeys({
      profileKey: "linkedin.com/in/jane-roe",
      displayName: "Dr. Jane Roe, MD",
      employer: "Acme Health, LLC",
    });
    const b = await suppressionKeys({ displayName: "Jane Roe", employer: "ACME Health Inc" });
    expect(a).toHaveLength(2);
    expect(a.every((k) => /^[0-9a-f]{64}$/.test(k.keyHash))).toBe(true);
    const stored = new Set(a.map((k) => `${k.keyKind}:${k.keyHash}`));
    expect(isSuppressed(b, stored)).toBe(true);
    expect(
      isSuppressed(
        await suppressionKeys({ displayName: "Jane Roe", employer: "Other Co" }),
        stored,
      ),
    ).toBe(false);
  });
  it("does not create a name+employer key without an employer (no name-only suppression)", async () => {
    expect(await suppressionKeys({ displayName: "Jane Roe" })).toEqual([]);
  });
});
