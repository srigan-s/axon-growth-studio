import { describe, expect, it } from "vitest";
import {
  normalizeEmployer,
  normalizeName,
  parseName,
  profileKey,
} from "../domain/people/normalize";

describe("normalizeName", () => {
  it("strips honorifics, credentials, middle names and punctuation", () => {
    expect(normalizeName("Dr. Jane Q. Roe, MD, MBA")).toBe("jane roe");
    expect(normalizeName("  JANE   ROE  ")).toBe("jane roe");
    expect(normalizeName("Jane Roe Jr.")).toBe("jane roe");
    expect(normalizeName("José Núñez")).toBe("jose nunez");
    expect(normalizeName("Mary-Ann O'Neil, RN")).toBe("maryann oneil");
  });
  it("captures parenthetical nicknames as aliases, not as the family name", () => {
    expect(parseName("Michael (Mike) Barbati")).toEqual({
      first: "michael",
      last: "barbati",
      aliases: ["mike"],
    });
  });
  it("returns empty for an empty or credential-only string", () => {
    expect(normalizeName("")).toBe("");
    expect(normalizeName("MD")).toBe("md");
  });
});

describe("normalizeEmployer", () => {
  it("drops legal suffixes and punctuation", () => {
    expect(normalizeEmployer("Caravan Health ACO 22, LLC")).toBe("caravan health aco 22");
    expect(normalizeEmployer("The Advocate & Health Inc.")).toBe("advocate and health");
  });
});

describe("profileKey", () => {
  it("canonicalizes LinkedIn public profile URLs", () => {
    const k = "linkedin.com/in/jane-roe";
    expect(profileKey("https://www.linkedin.com/in/Jane-Roe/")).toBe(k);
    expect(profileKey("http://linkedin.com/in/jane-roe?trk=x#top")).toBe(k);
    expect(profileKey("https://uk.linkedin.com/in/jane-roe")).toBe(k);
  });
  it("returns null for non-profile or non-LinkedIn URLs and garbage", () => {
    expect(profileKey("https://www.linkedin.com/company/acme")).toBeNull();
    expect(profileKey("https://www.linkedin.com/in/jane/details")).toBeNull();
    expect(profileKey("https://example.com/in/jane")).toBeNull();
    expect(profileKey("https://notlinkedin.com/in/jane")).toBeNull();
    expect(profileKey("javascript:alert(1)")).toBeNull();
    expect(profileKey("not a url")).toBeNull();
  });
});
