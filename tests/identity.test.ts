import { describe, expect, it } from "vitest";
import { hasAnyRole, normalizeRoles } from "../domain/authz";
import { parseSourceDate } from "../domain/dates";
import { appendNameHistory, canonicalKey, normalizeAcoId } from "../domain/identity";
import { checkWebsite } from "../domain/roster/website";

describe("identity", () => {
  it("normalizes and validates ACO IDs", () => {
    expect(normalizeAcoId(" a1234 ")).toBe("A1234");
    expect(normalizeAcoId("A123")).toBeNull();
    expect(normalizeAcoId("A12345")).toBeNull();
    expect(normalizeAcoId("")).toBeNull();
    expect(canonicalKey("A1234")).toBe("mssp:A1234");
  });

  it("appends name history only when the name changes and never rewrites it", () => {
    const h1 = appendNameHistory([], "Atlantic ACO", "s1");
    const same = appendNameHistory(h1, "Atlantic ACO", "s2");
    const changed = appendNameHistory(same, "AHS ACO, LLC", "s3");
    expect(same).toEqual([{ name: "Atlantic ACO", snapshotId: "s1" }]);
    expect(changed).toEqual([
      { name: "Atlantic ACO", snapshotId: "s1" },
      { name: "AHS ACO, LLC", snapshotId: "s3" },
    ]);
  });
});

describe("dates", () => {
  it("parses the three source forms and rejects impossible dates", () => {
    expect(parseSourceDate("01/01/2016")).toBe("2016-01-01");
    expect(parseSourceDate("7/1/2019")).toBe("2019-07-01");
    expect(parseSourceDate("2019-07-01")).toBe("2019-07-01");
    expect(parseSourceDate("02/29/2024")).toBe("2024-02-29");
    expect(parseSourceDate("02/29/2025")).toBeNull();
    expect(parseSourceDate("13/01/2025")).toBeNull();
    expect(parseSourceDate("garbage")).toBeNull();
  });
});

describe("website", () => {
  it("builds safe https links for bare hosts and keeps http(s) URLs", () => {
    expect(checkWebsite("AZBestCare.org")).toEqual({ ok: true, link: "https://AZBestCare.org" });
    expect(checkWebsite("www.augustacarepartners.com/about-us/")).toMatchObject({ ok: true });
    expect(checkWebsite("https://www.example.org/x")).toMatchObject({ ok: true });
  });
  it("rejects dangerous or malformed values", () => {
    expect(checkWebsite("javascript:alert(1)")).toMatchObject({ ok: false });
    expect(checkWebsite("data:text/html,<b>")).toMatchObject({ ok: false });
    expect(checkWebsite("ftp://example.org")).toMatchObject({ ok: false });
    expect(checkWebsite("two words.org")).toMatchObject({ ok: false });
    expect(checkWebsite("nodots")).toMatchObject({ ok: false });
  });
});

describe("authz", () => {
  it("roles are additive and admin does not imply the others", () => {
    expect(hasAnyRole(["admin"], ["reviewer"])).toBe(false);
    expect(hasAnyRole(["admin", "reviewer"], ["reviewer"])).toBe(true);
    expect(normalizeRoles(["reviewer", "bogus", "admin", "admin"])).toEqual(["admin", "reviewer"]);
  });
});
