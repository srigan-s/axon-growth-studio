import { classifyEligibility, type Eligibility } from "../../domain/people/eligibility";
import {
  isSuppressed,
  nameOnlyKey,
  type SuppressionKey,
  suppressionKeys,
} from "../../domain/people/identity";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Ctx = QueryCtx | MutationCtx;

/**
 * Eligibility of one affiliation, derived at read time from its claims (never stored). Shared by
 * `leadership.listPeople` and `network.listPathsForOrganization` so a person is classified identically
 * everywhere; the network can never see a target the People tab would not count.
 */
export function eligibilityOf(
  a: Doc<"affiliations">,
  p: Doc<"professionals">,
  claims: readonly Doc<"evidenceClaims">[],
  now: number,
): Eligibility {
  return classifyEligibility(
    {
      title: a.title,
      reviewState: a.reviewState,
      hasProfileKey: !!p.profileKey,
      suppressed: p.suppressedAt !== undefined,
      identityConflictUnresolved: p.identityConflictOf !== undefined,
      claims: claims.map((c) => ({
        claimType: c.claimType,
        sourceKind: c.sourceKind,
        verification: c.verification,
        url: c.url,
        checkedAt: c.checkedAt,
        ...(c.confirmedBy ? { confirmedBy: c.confirmedBy } : {}),
        ...(c.confirmedAt !== undefined ? { confirmedAt: c.confirmedAt } : {}),
      })),
    },
    now,
  );
}

/**
 * Every hashed key that stops a person from being created again: the profile key, and the name with each
 * employer and each target ACO they were affiliated with. Raw names are never stored in `suppressions`.
 */
export async function personSuppressionKeys(
  p: Doc<"professionals">,
  affiliations: readonly Doc<"affiliations">[],
): Promise<SuppressionKey[]> {
  const keys: SuppressionKey[] = await suppressionKeys({
    profileKey: p.profileKey ?? null,
    displayName: p.displayName,
    employer: null,
  });
  keys.push(await nameOnlyKey(p.displayName, !!p.profileKey));
  for (const a of affiliations) {
    keys.push(
      ...(
        await suppressionKeys({
          displayName: p.displayName,
          employer: a.employerName,
          targetOrganizationId: a.targetOrganizationId,
        })
      ).filter((k) => k.keyKind !== "profile"),
    );
  }
  return keys;
}

/** Stores keys not already stored; idempotent. */
export async function recordSuppressions(
  ctx: MutationCtx,
  a: {
    workspaceId: Id<"workspaces">;
    keys: readonly SuppressionKey[];
    reason: string | undefined;
    actor: string;
    now: number;
  },
): Promise<void> {
  const seen = new Set<string>();
  for (const k of a.keys) {
    const id = `${k.keyKind}:${k.keyHash}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const dup = await ctx.db
      .query("suppressions")
      .withIndex("by_workspace_key", (q) =>
        q.eq("workspaceId", a.workspaceId).eq("keyKind", k.keyKind).eq("keyHash", k.keyHash),
      )
      .first();
    if (!dup) {
      await ctx.db.insert("suppressions", {
        workspaceId: a.workspaceId,
        keyKind: k.keyKind,
        keyHash: k.keyHash,
        ...(a.reason ? { reason: a.reason.slice(0, 200) } : {}),
        createdBy: a.actor,
        createdAt: a.now,
      });
    }
  }
}

/** True when any of the person's hashed keys is stored as a suppression in this workspace. */
export async function suppressedAny(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  keys: SuppressionKey[],
): Promise<boolean> {
  const stored = new Set<string>();
  for (const k of keys) {
    const hit = await ctx.db
      .query("suppressions")
      .withIndex("by_workspace_key", (q) =>
        q.eq("workspaceId", workspaceId).eq("keyKind", k.keyKind).eq("keyHash", k.keyHash),
      )
      .first();
    if (hit) stored.add(`${k.keyKind}:${k.keyHash}`);
  }
  return isSuppressed(keys, stored);
}
