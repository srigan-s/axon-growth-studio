import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { personSuppressionKeys, recordSuppressions } from "./lib/peopleRead";

/** Why a person is being deleted. Stored (as a code, never free text) in the suppression and the audit record. */
export const DELETE_REASONS = ["provider_notice", "subject_request", "other"] as const;
const reasonV = v.union(
  v.literal("provider_notice"),
  v.literal("subject_request"),
  v.literal("other"),
);

/** A person with more dependents than this is refused whole rather than half deleted (one transaction). */
const MAX_DEPENDENTS = 2_000;

/**
 * Admin only, workspace scoped. Permanently deletes one professional and everything that exists only because
 * of them, in one transaction (all or nothing):
 *   - the professional row (name, profile link, profile key);
 *   - their affiliations and every evidence claim under them (excerpts, reviewer notes, source links);
 *   - every network edge that touches them, active or ended, and in either direction;
 *   - any `identityConflictOf` pointer another person holds to them (so nothing dangles).
 * It keeps only (a) SHA-256 suppression keys, so discovery cannot recreate them (profile key, name with each
 * employer, and name with each target ACO), and (b) an audit record holding the actor, the removed row id,
 * a reason code and counts: no name, link or other identifying text. Synthetic people are fictional, so they
 * are deleted without keeping suppression keys.
 *
 * Idempotent: deleting a person who is already gone succeeds and reports `deleted: false`. A person in
 * another workspace is NOT_FOUND, exactly as for every other workspace-scoped function.
 */
export const deleteProfessional = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    professionalId: v.id("professionals"),
    reason: reasonV,
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const row = await ctx.db.get(args.professionalId);
    if (row === null) {
      return { ok: true as const, deleted: false, affiliations: 0, claims: 0, edges: 0 };
    }
    const p = assertOwned(row, args.workspaceId);

    const affiliations = await ctx.db
      .query("affiliations")
      .withIndex("by_professional", (q) => q.eq("professionalId", p._id))
      .take(MAX_DEPENDENTS + 1);
    const asA = await ctx.db
      .query("networkEdges")
      .withIndex("by_workspace_a", (q) => q.eq("workspaceId", args.workspaceId).eq("aId", p._id))
      .take(MAX_DEPENDENTS + 1);
    const asB = await ctx.db
      .query("networkEdges")
      .withIndex("by_workspace_b", (q) => q.eq("workspaceId", args.workspaceId).eq("bId", p._id))
      .take(MAX_DEPENDENTS + 1);
    const claims: Id<"evidenceClaims">[] = [];
    for (const a of affiliations) {
      const rows = await ctx.db
        .query("evidenceClaims")
        .withIndex("by_affiliation", (q) => q.eq("affiliationId", a._id))
        .take(MAX_DEPENDENTS + 1);
      claims.push(...rows.map((c) => c._id));
    }
    if (
      affiliations.length > MAX_DEPENDENTS ||
      asA.length > MAX_DEPENDENTS ||
      asB.length > MAX_DEPENDENTS ||
      claims.length > MAX_DEPENDENTS
    ) {
      fail(
        "CONFLICT",
        "too_many_dependents: this person has too many records to delete safely at once.",
      );
    }

    const now = Date.now();
    // Keys first, from the data about to be deleted. They are the only thing that outlives the person.
    if (p.origin !== "synthetic") {
      await recordSuppressions(ctx, {
        workspaceId: args.workspaceId,
        keys: await personSuppressionKeys(p, affiliations),
        reason: `deleted:${args.reason}`,
        actor: identity.tokenIdentifier,
        now,
      });
    }

    // Other people flagged as a possible duplicate of this one: a conflict can only arise between people
    // sharing a profile key, so that index finds every holder. Clear the pointer rather than leave it dangling.
    let unlinked = 0;
    if (p.profileKey) {
      const key = p.profileKey;
      const sameKey = await ctx.db
        .query("professionals")
        .withIndex("by_workspace_profile", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("profileKey", key),
        )
        .collect();
      for (const other of sameKey) {
        if (other._id !== p._id && other.identityConflictOf === p._id) {
          await ctx.db.patch(other._id, { identityConflictOf: undefined, updatedAt: now });
          unlinked++;
        }
      }
    }

    for (const id of claims) await ctx.db.delete(id);
    for (const a of affiliations) await ctx.db.delete(a._id);
    const edgeIds = new Set<Id<"networkEdges">>();
    for (const e of [...asA, ...asB]) {
      if (edgeIds.has(e._id)) continue;
      edgeIds.add(e._id);
      await ctx.db.delete(e._id);
    }
    await ctx.db.delete(p._id);

    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "professional.deleted",
      String(p._id),
      `reason=${args.reason};affiliations=${affiliations.length};claims=${claims.length};edges=${edgeIds.size};unlinked=${unlinked}`,
    );
    return {
      ok: true as const,
      deleted: true,
      affiliations: affiliations.length,
      claims: claims.length,
      edges: edgeIds.size,
    };
  },
});
