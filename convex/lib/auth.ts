import type { UserIdentity } from "convex/server";
import { hasAnyRole, type Role } from "../../domain/authz";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./errors";

type Ctx = QueryCtx | MutationCtx;

export type Member = { identity: UserIdentity; membership: Doc<"memberships"> };

/**
 * The single server-side guard for every workspace-scoped function.
 * Order matters: authentication, then membership, then role. A caller with no membership in the
 * workspace gets NOT_FOUND so that the workspace's existence is not disclosed. Roles come from the
 * memberships table only; nothing the client sends is trusted.
 */
export async function requireMember(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  anyOf?: readonly Role[],
): Promise<Member> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("UNAUTHENTICATED", "Sign in required.");
  const membership = await ctx.db
    .query("memberships")
    .withIndex("by_workspace_subject", (q) =>
      q.eq("workspaceId", workspaceId).eq("subject", identity.tokenIdentifier),
    )
    .unique();
  if (!membership?.active) fail("NOT_FOUND", "Workspace not found.");
  if (anyOf && !hasAnyRole(membership.roles, anyOf)) fail("FORBIDDEN", "Insufficient role.");
  return { identity, membership };
}

/** Loads a workspace-owned document, returning NOT_FOUND for another workspace's resource. */
export function assertOwned<T extends { workspaceId: Id<"workspaces"> }>(
  doc: T | null,
  workspaceId: Id<"workspaces">,
): T {
  if (!doc || doc.workspaceId !== workspaceId) fail("NOT_FOUND", "Resource not found.");
  return doc;
}

export async function audit(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  actor: string,
  action: string,
  resource: string,
  details?: string,
): Promise<void> {
  await ctx.db.insert("auditEvents", {
    workspaceId,
    actor,
    action,
    resource,
    ...(details === undefined ? {} : { details }),
    at: Date.now(),
  });
}
