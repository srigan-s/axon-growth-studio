import { v } from "convex/values";
import { normalizeRoles, type Role } from "../domain/authz";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { fail } from "./lib/errors";
import { roleValidator } from "./lib/validators";

const WORKSPACE_NAME = "Axon Growth Studio";

async function provision(
  ctx: MutationCtx,
  name: string,
  adminSubject: string,
  actor: string,
  roles: Role[] = ["admin"],
): Promise<{ workspaceId: Id<"workspaces"> }> {
  if (name.trim().length === 0 || adminSubject.trim().length === 0) {
    fail("INVALID_INPUT", "name and adminSubject are required.");
  }
  // One workspace per deployment: refuse if any workspace exists.
  if (await ctx.db.query("workspaces").first()) {
    fail("CONFLICT", "Already bootstrapped: a workspace exists.");
  }
  const now = Date.now();
  const workspaceId = await ctx.db.insert("workspaces", { name: name.trim(), createdAt: now });
  await ctx.db.insert("memberships", {
    workspaceId,
    subject: adminSubject.trim(),
    roles,
    active: true,
    createdAt: now,
  });
  await ctx.db.insert("auditEvents", {
    workspaceId,
    actor,
    action: "workspace.created",
    resource: workspaceId,
    at: now,
  });
  return { workspaceId };
}

/**
 * Operator-run provisioning (internal: unreachable from browsers). Fallback to the self-service claim:
 *   npx convex run bootstrap:createWorkspaceWithAdmin '{"name":"...","adminSubject":"<token identifier>"}'
 */
export const createWorkspaceWithAdmin = internalMutation({
  args: {
    name: v.string(),
    adminSubject: v.string(),
    roles: v.optional(v.array(roleValidator)),
  },
  handler: (ctx, { name, adminSubject, roles }) =>
    provision(
      ctx,
      name,
      adminSubject,
      "system:operator",
      normalizeRoles(["admin", ...(roles ?? [])]),
    ),
});

type ClaimCheck =
  | { ok: true; subject: string }
  | { ok: false; reason: "unauthenticated" | "disabled" | "workspace_exists" | "email_mismatch" };

/**
 * Self-service first-admin claim. It succeeds only when ALL hold: the caller is authenticated, the
 * deployment owner has set BOOTSTRAP_ADMIN_EMAIL on the Convex deployment, no workspace exists yet,
 * and the caller's token carries that exact email with email_verified = true. Roles are never taken
 * from the client.
 */
async function checkClaim(ctx: QueryCtx | MutationCtx): Promise<ClaimCheck> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return { ok: false, reason: "unauthenticated" };
  const allowed = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  if (!allowed) return { ok: false, reason: "disabled" };
  if (await ctx.db.query("workspaces").first()) return { ok: false, reason: "workspace_exists" };
  if (identity.emailVerified !== true || identity.email?.trim().toLowerCase() !== allowed) {
    return { ok: false, reason: "email_mismatch" };
  }
  return { ok: true, subject: identity.tokenIdentifier };
}

export type ClaimDiagnostics = {
  email: "absent" | "present";
  emailMatches: boolean | null;
  emailVerified: "true" | "false" | "absent" | "not_boolean";
  rawEmailVerifiedClaim: "absent" | "boolean" | "string" | "other";
};

/** Describes the CALLER's own token claims by kind only; no values are ever returned. */
function diagnose(
  identity: Awaited<ReturnType<QueryCtx["auth"]["getUserIdentity"]>>,
): ClaimDiagnostics | null {
  if (!identity) return null;
  const allowed = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const email = typeof identity.email === "string" ? identity.email.trim().toLowerCase() : null;
  const raw = (identity as Record<string, unknown>).email_verified;
  const verified: unknown = identity.emailVerified;
  return {
    email: email ? "present" : "absent",
    emailMatches: email && allowed ? email === allowed : null,
    emailVerified:
      verified === true
        ? "true"
        : verified === false
          ? "false"
          : verified === undefined
            ? "absent"
            : "not_boolean",
    rawEmailVerifiedClaim:
      raw === undefined
        ? "absent"
        : typeof raw === "boolean"
          ? "boolean"
          : typeof raw === "string"
            ? "string"
            : "other",
  };
}

/** Lets the onboarding screen decide what to show. Discloses a coarse reason code and claim kinds. */
export const claimStatus = query({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ canClaim: boolean; reason: string | null; claims: ClaimDiagnostics | null }> => {
    const check = await checkClaim(ctx);
    return {
      canClaim: check.ok,
      reason: check.ok ? null : check.reason,
      claims: check.ok ? null : diagnose(await ctx.auth.getUserIdentity()),
    };
  },
});

export const claimFirstAdmin = mutation({
  args: {},
  handler: async (ctx): Promise<{ workspaceId: Id<"workspaces"> }> => {
    const check = await checkClaim(ctx);
    if (!check.ok) {
      fail(
        check.reason === "unauthenticated" ? "UNAUTHENTICATED" : "FORBIDDEN",
        "First-admin claim is not available for this account.",
      );
    }
    return provision(ctx, WORKSPACE_NAME, check.subject, "system:bootstrap-claim");
  },
});
