import { v } from "convex/values";
import { hasContactPattern } from "../domain/people/sanitize";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";

/**
 * Manual account notes (M4.4). Notes are unverified, user-entered organizational context. Nothing here
 * feeds scoring, evidence coverage, opportunity matching, introduction ranking, outreach approval
 * fingerprints or any model prompt: no other module imports this one. Audit events carry the note id
 * and organization id only, never the text.
 */
export const NOTE_MAX = 2000;
export const NOTES_PER_ACCOUNT_MAX = 100;
const WRITE_ROLES = ["admin", "analyst"] as const;

function cleanBody(raw: string): string {
  const body = raw.trim();
  if (body.length === 0) fail("INVALID_INPUT", "Write something before saving.");
  if (body.length > NOTE_MAX) fail("INVALID_INPUT", `Notes are limited to ${NOTE_MAX} characters.`);
  if (hasContactPattern(body)) {
    fail(
      "INVALID_INPUT",
      "Remove email addresses and phone numbers. Notes are for organizational context, not personal contact details or patient information.",
    );
  }
  return body;
}

const authorNameOf = (identity: { name?: string; nickname?: string; givenName?: string }) =>
  (identity.name ?? identity.nickname ?? identity.givenName ?? "Team member").slice(0, 80);

/** Newest updated first; creation order breaks ties, so the order is stable. */
export const list = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { identity, membership } = await requireMember(ctx, args.workspaceId);
    assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const rows = await ctx.db
      .query("accountNotes")
      .withIndex("by_workspace_org_updated", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("organizationId", args.organizationId),
      )
      .order("desc")
      .take(NOTES_PER_ACCOUNT_MAX);
    const isAdmin = membership.roles.includes("admin");
    return {
      canAdd: membership.roles.some((r) => (WRITE_ROLES as readonly string[]).includes(r)),
      notes: rows.map((n) => ({
        id: n._id,
        body: n.body,
        authorName: n.authorName,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        mine: n.authorSubject === identity.tokenIdentifier,
        canChange: isAdmin || n.authorSubject === identity.tokenIdentifier,
      })),
    };
  },
});

export const add = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    organizationId: v.id("organizations"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, WRITE_ROLES);
    const org = assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const body = cleanBody(args.body);
    const existing = await ctx.db
      .query("accountNotes")
      .withIndex("by_workspace_org_updated", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("organizationId", org._id),
      )
      .take(NOTES_PER_ACCOUNT_MAX);
    if (existing.length >= NOTES_PER_ACCOUNT_MAX) {
      fail(
        "INVALID_INPUT",
        `An account can hold ${NOTES_PER_ACCOUNT_MAX} notes. Delete one first.`,
      );
    }
    const now = Date.now();
    const id = await ctx.db.insert("accountNotes", {
      workspaceId: args.workspaceId,
      organizationId: org._id,
      authorSubject: identity.tokenIdentifier,
      authorName: authorNameOf(identity),
      body,
      createdAt: now,
      updatedAt: now,
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "note.added",
      `note:${id}`,
      `organization=${org._id}`,
    );
    return { id };
  },
});

async function loadChangeable(
  ctx: Parameters<typeof requireMember>[0],
  workspaceId: Id<"workspaces">,
  noteId: Id<"accountNotes">,
) {
  const { identity, membership } = await requireMember(ctx, workspaceId, WRITE_ROLES);
  const note = assertOwned(await ctx.db.get(noteId), workspaceId) as Doc<"accountNotes">;
  const isAdmin = membership.roles.includes("admin");
  if (!isAdmin && note.authorSubject !== identity.tokenIdentifier) {
    fail("FORBIDDEN", "Only the author or an admin can change this note.");
  }
  return { identity, note };
}

export const update = mutation({
  args: { workspaceId: v.id("workspaces"), noteId: v.id("accountNotes"), body: v.string() },
  handler: async (ctx, args) => {
    const { identity, note } = await loadChangeable(ctx, args.workspaceId, args.noteId);
    const body = cleanBody(args.body);
    if (body === note.body) return { changed: false };
    await ctx.db.patch(note._id, { body, updatedAt: Date.now() });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "note.updated",
      `note:${note._id}`,
      `organization=${note.organizationId}`,
    );
    return { changed: true };
  },
});

/** Hard delete. The audit event keeps only the note and organization ids, so the text is not retained. */
export const remove = mutation({
  args: { workspaceId: v.id("workspaces"), noteId: v.id("accountNotes") },
  handler: async (ctx, args) => {
    const { identity, note } = await loadChangeable(ctx, args.workspaceId, args.noteId);
    await ctx.db.delete(note._id);
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "note.deleted",
      `note:${note._id}`,
      `organization=${note.organizationId}`,
    );
    return { ok: true };
  },
});
