import { v } from "convex/values";

export const roleValidator = v.union(
  v.literal("admin"),
  v.literal("analyst"),
  v.literal("reviewer"),
);

export const cellValidator = v.union(
  v.object({
    state: v.literal("present"),
    value: v.union(v.string(), v.number(), v.boolean(), v.array(v.string())),
  }),
  v.object({ state: v.literal("missing") }),
  v.object({ state: v.literal("suppressed"), raw: v.string() }),
  v.object({ state: v.literal("not_applicable"), raw: v.string() }),
  v.object({ state: v.literal("unclassified"), raw: v.string() }),
  v.object({ state: v.literal("invalid"), raw: v.string(), reason: v.string() }),
);

export const cellsValidator = v.array(v.object({ column: v.string(), cell: cellValidator }));

export const issuesValidator = v.array(
  v.object({ column: v.union(v.string(), v.null()), reason: v.string() }),
);

export const snapshotStatusValidator = v.union(
  v.literal("staging"),
  v.literal("validated"),
  v.literal("active"),
  v.literal("superseded"),
  v.literal("failed"),
);

export const failureKindValidator = v.union(
  v.literal("validation"),
  v.literal("operational"),
  v.literal("conflict"),
);

export const provenanceValidator = v.union(
  v.object({ kind: v.literal("original") }),
  v.object({
    kind: v.literal("sanitized_fixture"),
    originalSha256: v.string(),
    derivation: v.string(),
  }),
);
