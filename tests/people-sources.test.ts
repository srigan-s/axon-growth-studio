import { describe, expect, it } from "vitest";
import { classifySource, registrableDomain } from "../domain/people/sources";
import { email } from "./contactSamples";

const SITES = ["https://www.example-aco.org/reporting"];

describe("classifySource", () => {
  it("classifies first-party, official, provider and third-party", () => {
    expect(classifySource("https://example-aco.org/leadership", SITES)).toMatchObject({
      kind: "first_party",
      fetchable: true,
    });
    expect(classifySource("https://www.example-aco.org/x/y.html", SITES)?.kind).toBe("first_party");
    expect(classifySource("https://data.cms.gov/page")).toMatchObject({
      kind: "official",
      fetchable: true,
    });
    expect(classifySource("https://news.example.com/a", SITES)).toMatchObject({
      kind: "third_party",
      fetchable: true,
    });
  });
  it("never fetches LinkedIn or other profile aggregators", () => {
    expect(classifySource("https://www.linkedin.com/in/jane-roe")).toEqual({
      kind: "provider",
      domain: "linkedin.com",
      fetchable: false,
    });
    expect(classifySource("https://api.sixtyfour.ai/x")?.fetchable).toBe(false);
  });
  it("rejects non-https, credentials and garbage; a lookalike domain is not first-party", () => {
    expect(classifySource("http://example-aco.org", SITES)).toBeNull();
    expect(classifySource(`https://u:p${email("", "example-aco.org")}`, SITES)).toBeNull();
    expect(classifySource("nope")).toBeNull();
    expect(classifySource("https://example-aco.org.evil.test/x", SITES)?.kind).toBe("third_party");
  });
  it("handles two-level suffixes", () => {
    expect(registrableDomain("a.b.example.co.uk")).toBe("example.co.uk");
    expect(registrableDomain("www.example.com")).toBe("example.com");
  });
});
