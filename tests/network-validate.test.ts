import { describe, expect, it } from "vitest";
import {
  type EdgeInput,
  type EndpointFacts,
  edgeKey,
  pairKey,
  validateEdge,
} from "../domain/network/validate";

const W = "w1";
const real: EndpointFacts = { workspaceId: W, origin: "manual", suppressed: false };
const syn: EndpointFacts = { workspaceId: W, origin: "synthetic", suppressed: false };
const edge = (o: Partial<EdgeInput> = {}): EdgeInput => ({
  aId: "a",
  bId: "b",
  kind: "relationship",
  strength: "established",
  basis: "manual_assertion",
  provider: "manual",
  ...o,
});
const check = (
  e: EdgeInput,
  a: EndpointFacts | undefined = real,
  b: EndpointFacts | undefined = real,
) => validateEdge(e, a, b, W);

describe("validateEdge", () => {
  it("accepts a valid manual relationship and a valid association", () => {
    expect(check(edge())).toEqual([]);
    expect(
      check(
        edge({
          kind: "association",
          strength: undefined,
          associationType: "board_service",
          evidenceUrl: "https://a.example/board",
        }),
      ),
    ).toEqual([]);
  });
  it("requires strength for relationships and forbids an association type", () => {
    expect(check(edge({ strength: undefined }))).toContain("strength_required");
    expect(check(edge({ associationType: "board_service" }))).toContain(
      "association_type_forbidden",
    );
  });
  it("strong needs supporting evidence AND reviewer confirmation with a date; neither alone is enough", () => {
    const confirm = { confirmedBy: "reviewer1", confirmedAt: 1_000 };
    const note = "Worked together on the 2025 ACO contract renewal";
    expect(check(edge({ strength: "strong" }))).toEqual([
      "strong_needs_supporting_evidence",
      "strong_needs_reviewer_confirmation",
    ]);
    expect(check(edge({ strength: "strong", note }))).toEqual([
      "strong_needs_reviewer_confirmation",
    ]);
    expect(check(edge({ strength: "strong", evidenceUrl: "https://a.example/x" }))).toEqual([
      "strong_needs_reviewer_confirmation",
    ]);
    expect(check(edge({ strength: "strong", ...confirm }))).toEqual([
      "strong_needs_supporting_evidence",
    ]);
    expect(check(edge({ strength: "strong", note: "met once", ...confirm }))).toEqual([
      "strong_needs_supporting_evidence",
    ]);
    expect(check(edge({ strength: "strong", note, ...confirm }))).toEqual([]);
    expect(
      check(edge({ strength: "strong", evidenceUrl: "https://a.example/x", ...confirm })),
    ).toEqual([]);
  });
  it("association needs a type and an evidence URL; weak association types are unrepresentable", () => {
    const base = edge({
      kind: "association",
      strength: undefined,
      associationType: "board_service",
    });
    expect(check(base)).toContain("association_needs_evidence_url");
    expect(
      check({ ...base, associationType: undefined, evidenceUrl: "https://a.example" }),
    ).toContain("association_type_required");
    expect(
      check({
        ...base,
        associationType: "shared_university" as never,
        evidenceUrl: "https://a.example",
      }),
    ).toContain("association_type_required");
    expect(check({ ...base, strength: "strong", evidenceUrl: "https://a.example" })).toContain(
      "strength_forbidden",
    );
  });
  it("synthetic edges need two synthetic endpoints; real edges never touch synthetic people", () => {
    const s = edge({ provider: "synthetic", basis: "synthetic_fixture" });
    expect(check(s, syn, syn)).toEqual([]);
    expect(check(s, syn, real)).toContain("synthetic_edge_needs_synthetic_endpoints");
    expect(check(edge(), real, syn)).toContain("real_edge_touches_synthetic_person");
  });
  it("rejects self edges, cross-workspace or missing endpoints, suppressed endpoints and Valley", () => {
    expect(check(edge({ bId: "a" }))).toContain("self_edge");
    expect(check(edge(), real, { ...real, workspaceId: "w2" })).toContain(
      "endpoint_not_in_workspace",
    );
    expect(validateEdge(edge(), undefined, real, W)).toContain("endpoint_not_in_workspace");
    expect(check(edge(), real, { ...real, suppressed: true })).toContain("endpoint_suppressed");
    expect(check(edge({ provider: "valley", basis: "valley_connection" }))).toContain(
      "valley_not_configured",
    );
  });
  it("basis must match provider; note length and URL are validated", () => {
    expect(check(edge({ basis: "synthetic_fixture" }))).toContain("basis_provider_mismatch");
    expect(check(edge({ note: "x".repeat(281) }))).toContain("note_too_long");
    expect(check(edge({ evidenceUrl: "http://a.example" }))).toContain("evidence_url_invalid");
  });
  it("pairKey is order independent", () => {
    expect(pairKey("b", "a")).toBe(pairKey("a", "b"));
  });
  it("edgeKey (D45) includes the kind: reversed pairs match, a relationship and an association do not", () => {
    expect(edgeKey("relationship", "b", "a")).toBe(edgeKey("relationship", "a", "b"));
    expect(edgeKey("relationship", "a", "b")).not.toBe(edgeKey("association", "a", "b"));
    expect(edgeKey("association", "a", "b")).toBe("association:a|b");
  });
});
