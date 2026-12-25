import { v } from "convex/values";
import { hasAnyRole } from "../domain/authz";
import { CAPS, derivePaths, type PathEdge, type PathTarget } from "../domain/network/paths";
import {
  type ConnectionView,
  countPaths,
  labelPeople,
  presentPaths,
} from "../domain/network/present";
import { valleyProvider } from "../domain/network/provider";
import {
  SYNTHETIC_EDGES,
  SYNTHETIC_LABEL,
  SYNTHETIC_PEOPLE,
  SYNTHETIC_TARGETS,
} from "../domain/network/synthetic";
import { EDGE_NOTE_MAX } from "../domain/network/types";
import {
  type EdgeInput,
  type EndpointFacts,
  edgeKey,
  validateEdge,
} from "../domain/network/validate";
import {
  isSyntheticAcoId,
  nameOnlyKey,
  resolveIdentity,
  suppressionKeys,
} from "../domain/people/identity";
import {
  normalizeEmployer,
  normalizeName,
  parseName,
  profileKey,
} from "../domain/people/normalize";
import { classifyRole } from "../domain/people/roles";
import { sanitizeUrl, stripContactPatterns } from "../domain/people/sanitize";
import { LIMITS } from "../domain/people/types";
import type { Doc, Id } from "./_generated/dataModel";
import { type MutationCtx, mutation, type QueryCtx, query } from "./_generated/server";
import { assertOwned, audit, requireMember } from "./lib/auth";
import { fail } from "./lib/errors";
import { eligibilityOf, suppressedAny } from "./lib/peopleRead";
import { associationTypeV, edgeBasisV, edgeKindV, strengthV } from "./lib/peopleValidators";

type Ctx = QueryCtx | MutationCtx;
const EDIT_ROLES = ["admin", "analyst", "reviewer"] as const;
const REVIEW_ROLES = ["admin", "reviewer"] as const;
const DAY = 24 * 3600 * 1000;

// ---------------------------------------------------------------- shared write path

async function activeEdgeFor(ctx: Ctx, workspaceId: Id<"workspaces">, key: string) {
  const rows = await ctx.db
    .query("networkEdges")
    .withIndex("by_workspace_edge", (q) => q.eq("workspaceId", workspaceId).eq("edgeKey", key))
    .collect();
  return rows.find((r) => r.endedAt === undefined) ?? null;
}

const factsOf = (p: Doc<"professionals"> | null): EndpointFacts | undefined =>
  p
    ? { workspaceId: p.workspaceId, origin: p.origin, suppressed: p.suppressedAt !== undefined }
    : undefined;

/**
 * The single place an edge is written, for manual entry, replacement and the synthetic loader. Endpoint
 * facts (workspace, origin, suppression) are loaded here, never taken from the caller; `validateEdge` then
 * enforces every edge invariant, and an active edge with the same key is refused (D45).
 */
async function writeEdge(
  ctx: MutationCtx,
  a: { workspaceId: Id<"workspaces">; input: EdgeInput; actor: string; now: number },
): Promise<Id<"networkEdges">> {
  const { input } = a;
  const pa = await ctx.db.get(input.aId as Id<"professionals">);
  const pb = await ctx.db.get(input.bId as Id<"professionals">);
  const errors = validateEdge(input, factsOf(pa), factsOf(pb), a.workspaceId);
  if (errors.length > 0) fail("INVALID_INPUT", errors.join(", "));
  const key = edgeKey(input.kind, input.aId, input.bId);
  if (await activeEdgeFor(ctx, a.workspaceId, key)) {
    fail("CONFLICT", "edge_exists: an active edge of this kind already joins these two people.");
  }
  const url =
    input.evidenceUrl === undefined ? undefined : (sanitizeUrl(input.evidenceUrl) ?? undefined);
  return ctx.db.insert("networkEdges", {
    workspaceId: a.workspaceId,
    edgeKey: key,
    aId: input.aId as Id<"professionals">,
    bId: input.bId as Id<"professionals">,
    kind: input.kind,
    ...(input.strength ? { strength: input.strength } : {}),
    ...(input.associationType ? { associationType: input.associationType } : {}),
    basis: input.basis,
    provider: input.provider,
    ...(url ? { evidenceUrl: url } : {}),
    ...(input.note ? { note: input.note } : {}),
    observedAt: a.now,
    lastConfirmedAt: a.now,
    ...(input.confirmedBy ? { confirmedBy: input.confirmedBy } : {}),
    createdBy: a.actor,
    createdAt: a.now,
  });
}

const cleanNote = (note: string | undefined): string | undefined => {
  if (note === undefined) return undefined;
  const t = stripContactPatterns(note).trim().slice(0, EDGE_NOTE_MAX);
  return t === "" ? undefined : t;
};

// ---------------------------------------------------------------- Beacon members (D46)

/**
 * Shared by Beacon-member and intermediary creation: validates the name and profile link, applies the
 * suppression check (by hashed key and by a suppressed person with the same key or name), and runs
 * canonical identity resolution against the workspace's real (non-synthetic) people.
 */
async function screenNewPerson(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  displayName: string,
  profileUrl: string | undefined,
) {
  const name = stripContactPatterns(displayName).trim();
  const parts = parseName(name);
  if (
    name !== displayName.trim() ||
    name.length > LIMITS.name ||
    parts.first === "" ||
    parts.last === ""
  ) {
    fail("INVALID_INPUT", "A first and last name are required, without contact details.");
  }
  let pk: string | null = null;
  let url: string | undefined;
  if (profileUrl !== undefined) {
    const clean = sanitizeUrl(profileUrl);
    pk = clean ? profileKey(clean) : null;
    if (!clean || !pk)
      fail("INVALID_INPUT", "profile_url_not_recognized: use a public professional profile link.");
    url = clean;
  }
  const normalized = normalizeName(name);
  const keys = await suppressionKeys({ profileKey: pk, displayName: name, employer: null });
  const pool = new Map<Id<"professionals">, Doc<"professionals">>();
  if (pk) {
    const key = pk;
    for (const p of await ctx.db
      .query("professionals")
      .withIndex("by_workspace_profile", (q) =>
        q.eq("workspaceId", workspaceId).eq("profileKey", key),
      )
      .collect())
      pool.set(p._id, p);
  }
  for (const p of await ctx.db
    .query("professionals")
    .withIndex("by_workspace_name", (q) =>
      q.eq("workspaceId", workspaceId).eq("normalizedName", normalized),
    )
    .collect())
    pool.set(p._id, p);
  // Suppression wins over everything: by hashed profile key, or by a suppressed person with the same key.
  if (
    (await suppressedAny(ctx, workspaceId, keys)) ||
    [...pool.values()].some(
      (p) =>
        p.suppressedAt !== undefined && p.origin !== "synthetic" && !!pk && p.profileKey === pk,
    )
  ) {
    fail("CONFLICT", "suppressed: this person was suppressed and cannot be added.");
  }
  // Same name as someone suppressed or deleted, without a link that tells them apart: ambiguous, refused.
  // A different profile link proves a different person, so an unrelated same-name person is not blocked.
  // A removed person who had no link cannot be told apart from anyone, so that case is refused with or
  // without a link. (No resolution tool exists yet: see docs/DATA_LIFECYCLE.md.)
  const ambiguousRow = [...pool.values()].some(
    (p) =>
      p.suppressedAt !== undefined &&
      p.origin !== "synthetic" &&
      p.normalizedName === normalized &&
      (!pk || !p.profileKey),
  );
  const ambiguousKey = await suppressedAny(ctx, workspaceId, [
    await nameOnlyKey(name, false),
    ...(pk ? [] : [await nameOnlyKey(name, true)]),
  ]);
  if (ambiguousRow || ambiguousKey) {
    fail(
      "CONFLICT",
      "ambiguous_suppressed: a person with this name was suppressed or deleted and this entry cannot be told apart from them. It is refused until an administrator resolves it.",
    );
  }
  const live = [...pool.values()].filter((p) => p.origin !== "synthetic");
  const decision = resolveIdentity(
    {
      workspaceId: workspaceId,
      displayName: name,
      ...(pk ? { profileKey: pk } : {}),
      targetOrganizationId: "",
      origin: "manual",
    },
    live.map((p) => ({
      id: p._id,
      workspaceId: p.workspaceId,
      displayName: p.displayName,
      normalizedName: p.normalizedName,
      ...(p.profileKey ? { profileKey: p.profileKey } : {}),
      origin: p.origin,
      targetOrganizationIds: [],
      suppressed: false,
    })),
  );
  return { name, normalized, pk, url, live, pool, decision };
}

/**
 * Admin only. A Beacon member is a canonical professional (`kind = beacon_member`) with no Clerk identity and
 * no application role: network membership is independent of who can sign in. Identity resolution and the
 * suppression check are the ones discovery uses; a real member is always origin `manual`, so a synthetic
 * member can only come from `loadSynthetic`.
 */
export const addBeaconMember = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    displayName: v.string(),
    profileUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const { name, normalized, pk, url, live, pool, decision } = await screenNewPerson(
      ctx,
      args.workspaceId,
      args.displayName,
      args.profileUrl,
    );
    if (decision.action === "merge") {
      const held = pool.get(decision.personId as Id<"professionals">);
      fail(
        "CONFLICT",
        held?.kind === "beacon_member"
          ? "member_exists: this person is already a Beacon member."
          : "identity_conflict: this person is already known as a prospect. Resolve that first.",
      );
    }
    if (decision.reason === "profile_key_name_conflict") {
      fail(
        "CONFLICT",
        "identity_conflict: this profile link belongs to a person with a different name.",
      );
    }
    if (live.some((p) => p.kind === "beacon_member" && p.normalizedName === normalized)) {
      fail("CONFLICT", "member_exists: a Beacon member with this name already exists.");
    }
    const members = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_kind", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", "beacon_member"),
      )
      .take(CAPS.members + 1);
    if (members.filter((m) => m.suppressedAt === undefined).length >= CAPS.members) {
      fail("CONFLICT", `member_cap: at most ${CAPS.members} Beacon members.`);
    }
    const now = Date.now();
    const professionalId = await ctx.db.insert("professionals", {
      workspaceId: args.workspaceId,
      displayName: name,
      normalizedName: normalized,
      ...(pk ? { profileKey: pk } : {}),
      ...(url ? { profileUrl: url } : {}),
      kind: "beacon_member",
      origin: "manual",
      createdBy: identity.tokenIdentifier,
      createdAt: now,
      updatedAt: now,
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "network.member_added",
      String(professionalId),
    );
    return { ok: true as const, professionalId };
  },
});

const DESCRIPTOR_MAX = 80;
const DESCRIPTOR_MIN = 2;

/** A known person with the same name, offered so the team can reuse them instead of creating a lookalike. */
async function candidateView(ctx: Ctx, p: Doc<"professionals">) {
  let connections = 0;
  for (const rows of [
    await ctx.db
      .query("networkEdges")
      .withIndex("by_workspace_a", (q) => q.eq("workspaceId", p.workspaceId).eq("aId", p._id))
      .take(21),
    await ctx.db
      .query("networkEdges")
      .withIndex("by_workspace_b", (q) => q.eq("workspaceId", p.workspaceId).eq("bId", p._id))
      .take(21),
  ])
    connections += rows.filter((r) => r.endedAt === undefined).length;
  return {
    id: p._id as string,
    name: p.displayName,
    descriptor: p.descriptor ?? null,
    role: p.kind === "beacon_member" ? ("beacon_member" as const) : ("intermediary" as const),
    addedAt: p.createdAt,
    hasProfileLink: p.profileKey !== undefined,
    connections: Math.min(connections, 20),
  };
}

/**
 * Adds an intermediary: an external professional the Beacon network knows who has no affiliation here yet.
 * Admin, analyst or reviewer. A person who is already a known external is reused rather than duplicated;
 * a suppressed person, a Beacon member or an unresolved identity conflict is refused.
 *
 * Same-name people are never merged by name alone and never created silently either. With no profile link that
 * tells them apart, an existing same-name person makes this return `similar_people` (nothing is written) and
 * the caller must either reuse that person or resubmit with a `descriptor` that says this is a different
 * individual. The check and the insert run in one transaction, so two concurrent submissions cannot both
 * slip past it: the second sees the first's row (or is retried by the database).
 */
export const addIntermediary = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    displayName: v.string(),
    profileUrl: v.optional(v.string()),
    descriptor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, EDIT_ROLES);
    const { name, normalized, pk, url, live, pool, decision } = await screenNewPerson(
      ctx,
      args.workspaceId,
      args.displayName,
      args.profileUrl,
    );
    if (decision.action === "merge") {
      const held = pool.get(decision.personId as Id<"professionals">);
      if (held?.kind === "beacon_member") {
        fail("CONFLICT", "member_exists: this person is a Beacon member, not an intermediary.");
      }
      if (held?.identityConflictOf !== undefined) {
        fail("CONFLICT", "identity_conflict: resolve the possible duplicate first.");
      }
      return {
        ok: true as const,
        professionalId: decision.personId as Id<"professionals">,
        existing: true,
      };
    }
    if (decision.reason === "profile_key_name_conflict") {
      fail(
        "CONFLICT",
        "identity_conflict: this profile link belongs to a person with a different name.",
      );
    }
    let descriptor: string | undefined;
    if (args.descriptor !== undefined) {
      const clean = stripContactPatterns(args.descriptor).trim();
      if (
        clean !== args.descriptor.trim() ||
        clean.length < DESCRIPTOR_MIN ||
        clean.length > DESCRIPTOR_MAX
      ) {
        fail(
          "INVALID_INPUT",
          `bad_descriptor: describe how this person differs in ${DESCRIPTOR_MIN} to ${DESCRIPTOR_MAX} characters, without contact details.`,
        );
      }
      descriptor = clean;
    }
    // A profile link on both sides that differs proves a different person; otherwise a same-name person is ambiguous.
    const similar = live.filter(
      (p) =>
        p.normalizedName === normalized && p.suppressedAt === undefined && (!pk || !p.profileKey),
    );
    if (similar.length > 0) {
      if (descriptor === undefined) {
        const candidates = await Promise.all(
          similar
            .sort((a, b) => a.createdAt - b.createdAt || (a._id < b._id ? -1 : 1))
            .slice(0, 5)
            .map((p) => candidateView(ctx, p)),
        );
        return { ok: false as const, reason: "similar_people" as const, candidates };
      }
      const taken = similar.some(
        (p) => (p.descriptor ?? "").toLowerCase() === descriptor?.toLowerCase(),
      );
      if (taken) {
        fail(
          "CONFLICT",
          "descriptor_taken: someone with this name and description already exists. Use that person or describe how this one differs.",
        );
      }
    }
    const now = Date.now();
    const professionalId = await ctx.db.insert("professionals", {
      workspaceId: args.workspaceId,
      displayName: name,
      normalizedName: normalized,
      ...(pk ? { profileKey: pk } : {}),
      ...(url ? { profileUrl: url } : {}),
      ...(descriptor ? { descriptor } : {}),
      kind: "external",
      origin: "manual",
      createdBy: identity.tokenIdentifier,
      createdAt: now,
      updatedAt: now,
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "network.intermediary_added",
      String(professionalId),
    );
    return { ok: true as const, professionalId, existing: false };
  },
});

const PEOPLE_LIST_CAP = 200;

/**
 * The people the network controls can pick from: Beacon members and known external people of the ACO's
 * data class (never suppressed or conflicted). Names only, no contact or profile details beyond the link
 * the member was entered with; `truncated` says the list is partial.
 */
export const listNetworkPeople = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const org = assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const synthetic = isSyntheticAcoId(org.externalId);
    const usable = (p: Doc<"professionals">) =>
      p.suppressedAt === undefined &&
      p.identityConflictOf === undefined &&
      (p.origin === "synthetic") === synthetic;
    const memberRows = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_kind", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", "beacon_member"),
      )
      .take(CAPS.members + 1);
    const externalRows = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_kind", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", "external"),
      )
      .take(PEOPLE_LIST_CAP + 1);
    const members = memberRows.slice(0, CAPS.members).filter(usable);
    const externals = externalRows.slice(0, PEOPLE_LIST_CAP).filter(usable);
    // One labelling for everyone listed, so same-name people are told apart the same way everywhere.
    const labels = labelPeople(
      [...members, ...externals].map((p) => ({
        id: p._id,
        name: p.displayName,
        descriptor: p.descriptor,
        addedAt: p.createdAt,
      })),
    );
    const view = (p: Doc<"professionals">) => ({
      id: p._id as string,
      name: p.displayName,
      label: labels.get(p._id) ?? p.displayName,
      descriptor: p.descriptor ?? null,
      addedAt: p.createdAt,
    });
    const byLabel = (a: { label: string; id: string }, b: { label: string; id: string }) =>
      a.label.localeCompare(b.label) || (a.id < b.id ? -1 : 1);
    return {
      members: members.map((p) => ({ ...view(p), profileUrl: p.profileUrl ?? null })).sort(byLabel),
      people: (
        await Promise.all(
          externals.map(async (p) => ({
            ...view(p),
            // An intermediary is a person the team added who has no role at any ACO (not a prospect).
            intermediary:
              (await ctx.db
                .query("affiliations")
                .withIndex("by_professional", (q) => q.eq("professionalId", p._id))
                .first()) === null,
          })),
        )
      ).sort(byLabel),
      truncated: memberRows.length > CAPS.members || externalRows.length > PEOPLE_LIST_CAP,
    };
  },
});

const CONNECTION_SCAN_CAP = 400;
const CONNECTION_SHOW_CAP = 100;

/**
 * Every active recorded connection of this ACO's data class, listed whether or not it forms an introduction
 * path (so a tie between two intermediaries is visible and manageable). Authoritative: read from
 * `networkEdges` here, not derived from paths or counted in the browser.
 *
 * Reads the first `CONNECTION_SCAN_CAP` edge rows of the workspace in index order. Ended edges and edges of
 * the other data class use up that allowance, so `truncated` reflects what was SCANNED, not what was shown:
 * when more rows exist than were scanned, or more qualifying rows than are shown, the list says it is
 * partial. Order is fixed: relationships before associations, then by label, then by edge key.
 */
export const listConnections = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const org = assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const synthetic = isSyntheticAcoId(org.externalId);
    const scanned = await ctx.db
      .query("networkEdges")
      .withIndex("by_workspace_edge", (q) => q.eq("workspaceId", args.workspaceId))
      .take(CONNECTION_SCAN_CAP + 1);
    const scanTruncated = scanned.length > CONNECTION_SCAN_CAP;
    const active = scanned.slice(0, CONNECTION_SCAN_CAP).filter((e) => e.endedAt === undefined);
    const people = new Map<Id<"professionals">, Doc<"professionals"> | null>();
    const load = async (id: Id<"professionals">) => {
      if (!people.has(id)) people.set(id, await ctx.db.get(id));
      return people.get(id) ?? null;
    };
    const usable = (p: Doc<"professionals"> | null): p is Doc<"professionals"> =>
      p !== null &&
      p.workspaceId === args.workspaceId &&
      p.suppressedAt === undefined &&
      (p.origin === "synthetic") === synthetic;
    const kept: { edge: Doc<"networkEdges">; a: Doc<"professionals">; b: Doc<"professionals"> }[] =
      [];
    for (const edge of active) {
      const a = await load(edge.aId);
      const b = await load(edge.bId);
      if (usable(a) && usable(b)) kept.push({ edge, a, b });
    }
    // Same-name people who are not on any edge still change how an endpoint must be labelled.
    const pool = new Map<string, Doc<"professionals">>();
    for (const k of kept) for (const p of [k.a, k.b]) pool.set(p._id, p);
    for (const name of new Set([...pool.values()].map((p) => p.normalizedName))) {
      for (const p of await ctx.db
        .query("professionals")
        .withIndex("by_workspace_name", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("normalizedName", name),
        )
        .take(10)) {
        if (usable(p)) pool.set(p._id, p);
      }
    }
    const labels = labelPeople(
      [...pool.values()].map((p) => ({
        id: p._id,
        name: p.displayName,
        descriptor: p.descriptor,
        addedAt: p.createdAt,
      })),
    );
    const label = (p: Doc<"professionals">) => labels.get(p._id) ?? p.displayName;
    const ordered = kept
      .map(({ edge, a, b }) => ({ edge, from: label(a), to: label(b) }))
      .sort(
        (x, y) =>
          (x.edge.kind === y.edge.kind ? 0 : x.edge.kind === "relationship" ? -1 : 1) ||
          x.from.localeCompare(y.from) ||
          x.to.localeCompare(y.to) ||
          (x.edge.edgeKey < y.edge.edgeKey ? -1 : x.edge.edgeKey > y.edge.edgeKey ? 1 : 0),
      );
    const shown = ordered.slice(0, CONNECTION_SHOW_CAP);
    const connections: ConnectionView[] = shown.map(({ edge: e, from, to }) => ({
      edgeId: e._id,
      kind: e.kind,
      fromId: e.aId,
      toId: e.bId,
      fromName: from,
      toName: to,
      strength: e.strength ?? null,
      associationType: e.associationType ?? null,
      provider: e.provider,
      basis: e.basis,
      evidenceUrl: e.evidenceUrl ?? null,
      note: e.note ?? null,
      lastConfirmedAt: e.lastConfirmedAt,
      confirmed: e.confirmedBy !== undefined,
    }));
    const truncatedReasons = [
      ...(scanTruncated ? ["connection_scan"] : []),
      ...(ordered.length > CONNECTION_SHOW_CAP ? ["connection_display"] : []),
    ];
    return {
      synthetic,
      connections,
      total: ordered.length,
      truncated: truncatedReasons.length > 0,
      truncatedReasons,
    };
  },
});

// ---------------------------------------------------------------- edges

const edgeArgs = {
  workspaceId: v.id("workspaces"),
  aId: v.id("professionals"),
  bId: v.id("professionals"),
  kind: edgeKindV,
  strength: v.optional(strengthV),
  associationType: v.optional(associationTypeV),
  basis: v.optional(edgeBasisV),
  evidenceUrl: v.optional(v.string()),
  note: v.optional(v.string()),
};

/**
 * Manual network entry. Admin, analyst or reviewer; a `strong` tie additionally needs admin or reviewer,
 * who is recorded as the confirmer. The provider is always `manual`: synthetic and Valley edges cannot be
 * created here.
 */
export const addEdge = mutation({
  args: edgeArgs,
  handler: async (ctx, args) => {
    const { identity, membership } = await requireMember(ctx, args.workspaceId, EDIT_ROLES);
    const reviewer = hasAnyRole(membership.roles, REVIEW_ROLES);
    if (args.strength === "strong" && !reviewer) {
      fail("FORBIDDEN", "Only an admin or reviewer can record a strong tie.");
    }
    const now = Date.now();
    const note = cleanNote(args.note);
    const edgeId = await writeEdge(ctx, {
      workspaceId: args.workspaceId,
      actor: identity.tokenIdentifier,
      now,
      input: {
        aId: args.aId,
        bId: args.bId,
        kind: args.kind,
        strength: args.strength,
        associationType: args.associationType,
        basis: args.basis ?? "manual_assertion",
        provider: "manual",
        evidenceUrl: args.evidenceUrl,
        note,
        ...(args.strength === "strong"
          ? { confirmedBy: identity.tokenIdentifier, confirmedAt: now }
          : {}),
      },
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "network.edge_added",
      String(edgeId),
    );
    return { ok: true as const, edgeId };
  },
});

/** Re-confirms a tie. Reviewer or admin only; this is the only way `lastConfirmedAt` advances (D37). */
export const confirmEdge = mutation({
  args: { workspaceId: v.id("workspaces"), edgeId: v.id("networkEdges") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, REVIEW_ROLES);
    const e = assertOwned(await ctx.db.get(args.edgeId), args.workspaceId);
    if (e.endedAt !== undefined) fail("CONFLICT", "This edge has ended.");
    const now = Date.now();
    const input = rowToInput(e, { confirmedBy: identity.tokenIdentifier, confirmedAt: now });
    const errors = validateEdge(
      input,
      factsOf(await ctx.db.get(e.aId)),
      factsOf(await ctx.db.get(e.bId)),
      args.workspaceId,
    );
    if (errors.length > 0) fail("INVALID_INPUT", errors.join(", "));
    await ctx.db.patch(e._id, { lastConfirmedAt: now, confirmedBy: identity.tokenIdentifier });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "network.edge_confirmed",
      String(e._id),
    );
    return { ok: true as const };
  },
});

export const endEdge = mutation({
  args: { workspaceId: v.id("workspaces"), edgeId: v.id("networkEdges") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, EDIT_ROLES);
    const e = assertOwned(await ctx.db.get(args.edgeId), args.workspaceId);
    if (e.endedAt === undefined) {
      await ctx.db.patch(e._id, { endedAt: Date.now() });
      await audit(
        ctx,
        args.workspaceId,
        identity.tokenIdentifier,
        "network.edge_ended",
        String(e._id),
      );
    }
    return { ok: true as const };
  },
});

/**
 * Changes a relationship's strength atomically (D45): the old edge ends and the new one is written in one
 * transaction, so a rejected replacement (for example a strong tie without evidence) leaves the old edge
 * untouched, and there is never a moment with two active edges or none. History stays as the ended row.
 */
export const replaceEdge = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    edgeId: v.id("networkEdges"),
    strength: strengthV,
    evidenceUrl: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity, membership } = await requireMember(ctx, args.workspaceId, EDIT_ROLES);
    const old = assertOwned(await ctx.db.get(args.edgeId), args.workspaceId);
    if (old.endedAt !== undefined) fail("CONFLICT", "This edge has already ended.");
    if (old.kind !== "relationship") {
      fail(
        "INVALID_INPUT",
        "Only a relationship has a strength. End the association and add a new one.",
      );
    }
    if (old.provider !== "manual")
      fail("FORBIDDEN", "Only manually entered edges can be replaced.");
    if (args.strength === "strong" && !hasAnyRole(membership.roles, REVIEW_ROLES)) {
      fail("FORBIDDEN", "Only an admin or reviewer can record a strong tie.");
    }
    const now = Date.now();
    await ctx.db.patch(old._id, { endedAt: now });
    const edgeId = await writeEdge(ctx, {
      workspaceId: args.workspaceId,
      actor: identity.tokenIdentifier,
      now,
      input: {
        aId: old.aId,
        bId: old.bId,
        kind: "relationship",
        strength: args.strength,
        basis: old.basis,
        provider: old.provider,
        evidenceUrl: args.evidenceUrl ?? old.evidenceUrl,
        note: args.note === undefined ? old.note : cleanNote(args.note),
        ...(args.strength === "strong"
          ? { confirmedBy: identity.tokenIdentifier, confirmedAt: now }
          : {}),
      },
    });
    await audit(
      ctx,
      args.workspaceId,
      identity.tokenIdentifier,
      "network.edge_replaced",
      String(edgeId),
    );
    return { ok: true as const, edgeId, replaced: old._id };
  },
});

function rowToInput(e: Doc<"networkEdges">, extra: Partial<EdgeInput> = {}): EdgeInput {
  return {
    aId: e.aId,
    bId: e.bId,
    kind: e.kind,
    strength: e.strength,
    associationType: e.associationType,
    basis: e.basis,
    provider: e.provider,
    evidenceUrl: e.evidenceUrl,
    note: e.note,
    confirmedBy: e.confirmedBy,
    confirmedAt: e.confirmedBy ? e.lastConfirmedAt : undefined,
    ...extra,
  };
}

// ---------------------------------------------------------------- synthetic scenario

/**
 * Loads the labelled synthetic scenario (members, intermediaries and three targets with their claims, plus
 * the worked-example edges) into a synthetic ACO. Admin only; refuses any real ACO. Idempotent: existing
 * people, affiliations and active edges are left alone, so a reload never advances a confirmation date.
 * Edges go through the same `writeEdge` validation as manual entry.
 */
export const loadSynthetic = mutation({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { identity } = await requireMember(ctx, args.workspaceId, ["admin"]);
    const org = assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    if (!isSyntheticAcoId(org.externalId)) {
      fail(
        "INVALID_INPUT",
        "synthetic_only: the synthetic scenario loads only into a synthetic ACO.",
      );
    }
    const now = Date.now();
    const ids = new Map<string, Id<"professionals">>();
    for (const p of SYNTHETIC_PEOPLE) {
      const normalized = normalizeName(p.name);
      const found = (
        await ctx.db
          .query("professionals")
          .withIndex("by_workspace_name", (q) =>
            q.eq("workspaceId", args.workspaceId).eq("normalizedName", normalized),
          )
          .collect()
      ).find((x) => x.origin === "synthetic");
      const pk = p.profileUrl ? profileKey(p.profileUrl) : null;
      ids.set(
        p.id,
        found
          ? found._id
          : await ctx.db.insert("professionals", {
              workspaceId: args.workspaceId,
              displayName: p.name,
              normalizedName: normalized,
              ...(pk ? { profileKey: pk, profileUrl: p.profileUrl } : {}),
              kind: p.kind,
              origin: "synthetic",
              createdBy: identity.tokenIdentifier,
              createdAt: now,
              updatedAt: now,
            }),
      );
    }
    for (const t of SYNTHETIC_TARGETS) {
      const professionalId = ids.get(t.personId) as Id<"professionals">;
      const have = await ctx.db
        .query("affiliations")
        .withIndex("by_professional", (q) => q.eq("professionalId", professionalId))
        .collect();
      if (have.some((a) => a.targetOrganizationId === org._id)) continue;
      const affiliationId = await ctx.db.insert("affiliations", {
        workspaceId: args.workspaceId,
        professionalId,
        targetOrganizationId: org._id,
        employerName: t.employer,
        employerNormalized: normalizeEmployer(t.employer),
        title: t.title,
        roleCategory: classifyRole(t.title),
        reviewState: "unreviewed",
        observedAt: now,
        origin: "synthetic",
      });
      for (const c of t.claims) {
        await ctx.db.insert("evidenceClaims", {
          workspaceId: args.workspaceId,
          affiliationId,
          claimType: c.claimType,
          sourceKind: c.sourceKind,
          url: c.url,
          domain: new URL(c.url).hostname,
          excerpt: SYNTHETIC_LABEL.slice(0, LIMITS.excerpt),
          verification: c.verification,
          checkedAt: now - c.ageDays * DAY,
        });
      }
    }
    let added = 0;
    for (const e of SYNTHETIC_EDGES) {
      const aId = ids.get(e.a) as Id<"professionals">;
      const bId = ids.get(e.b) as Id<"professionals">;
      if (await activeEdgeFor(ctx, args.workspaceId, edgeKey(e.kind, aId, bId))) continue;
      await writeEdge(ctx, {
        workspaceId: args.workspaceId,
        actor: identity.tokenIdentifier,
        now,
        input: {
          aId,
          bId,
          kind: e.kind,
          strength: e.strength,
          associationType: e.associationType,
          basis: "synthetic_fixture",
          provider: "synthetic",
          evidenceUrl: e.evidenceUrl,
          note: e.note,
          ...(e.confirmed ? { confirmedBy: "synthetic-fixture", confirmedAt: now } : {}),
        },
      });
      added++;
    }
    return { ok: true as const, label: SYNTHETIC_LABEL, people: ids.size, edgesAdded: added };
  },
});

// ---------------------------------------------------------------- paths

const toPathEdge = (e: Doc<"networkEdges">): PathEdge => ({
  id: e._id,
  aId: e.aId,
  bId: e.bId,
  kind: e.kind,
  strength: e.strength,
  associationType: e.associationType,
  basis: e.basis,
  provider: e.provider,
  evidenceUrl: e.evidenceUrl,
  note: e.note,
  confirmedBy: e.confirmedBy,
  lastConfirmedAt: e.lastConfirmedAt,
  endedAt: e.endedAt,
});

/** Edges touching one person through the two endpoint indexes; `cap + 1` rows are read to detect truncation. */
async function edgesOf(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  id: Id<"professionals">,
  cap: number,
) {
  const asA = await ctx.db
    .query("networkEdges")
    .withIndex("by_workspace_a", (q) => q.eq("workspaceId", workspaceId).eq("aId", id))
    .take(cap + 1);
  const asB = await ctx.db
    .query("networkEdges")
    .withIndex("by_workspace_b", (q) => q.eq("workspaceId", workspaceId).eq("bId", id))
    .take(cap + 1);
  const truncated = asA.length > cap || asB.length > cap;
  return { rows: [...asA.slice(0, cap), ...asB.slice(0, cap)], truncated };
}

const RELEVANCE_ORDER = { verified_leadership: 0, relevant_stakeholder: 1 } as const;
const ROLE_ORDER = { executive: 0, operational: 1, clinical: 2, other: 3 } as const;

/**
 * Ranked introduction paths to one ACO's decision-makers. Targets are derived from `classifyEligibility` at
 * read time (candidates, stale, conflicted, rejected and suppressed people never appear), traversal is
 * bounded and index-driven (no recursion), and the ranking is lexicographic with a stable tie-break.
 * Synthetic and real data never mix: members, intermediaries and edges must share the ACO's data class.
 */
export const listPathsForOrganization = query({
  args: { workspaceId: v.id("workspaces"), organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const org = assertOwned(await ctx.db.get(args.organizationId), args.workspaceId);
    const synthetic = isSyntheticAcoId(org.externalId);
    const sameClass = (p: Doc<"professionals">) => (p.origin === "synthetic") === synthetic;
    const now = Date.now();
    const truncated: string[] = [];

    const affs = await ctx.db
      .query("affiliations")
      .withIndex("by_workspace_target", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("targetOrganizationId", org._id),
      )
      .take(101);
    const candidates: { t: PathTarget; person: Doc<"professionals">; title: string }[] = [];
    for (const a of affs.slice(0, 100)) {
      const p = await ctx.db.get(a.professionalId);
      if (!p || p.workspaceId !== args.workspaceId || p.kind !== "external" || !sameClass(p))
        continue;
      if (p.suppressedAt !== undefined || p.identityConflictOf !== undefined) continue;
      const claims = await ctx.db
        .query("evidenceClaims")
        .withIndex("by_affiliation", (q) => q.eq("affiliationId", a._id))
        .collect();
      const e = eligibilityOf(a, p, claims, now);
      if (e.class !== "verified_leadership" && e.class !== "relevant_stakeholder") continue;
      candidates.push({
        t: { id: p._id, relevance: e.class, roleCategory: a.roleCategory },
        person: p,
        title: a.title,
      });
    }
    candidates.sort(
      (x, y) =>
        RELEVANCE_ORDER[x.t.relevance] - RELEVANCE_ORDER[y.t.relevance] ||
        ROLE_ORDER[x.t.roleCategory] - ROLE_ORDER[y.t.roleCategory] ||
        (x.t.id < y.t.id ? -1 : 1),
    );
    if (affs.length > 100) truncated.push("affiliations");
    if (candidates.length > CAPS.targets) truncated.push("targets");
    const targets = candidates.slice(0, CAPS.targets);

    const memberRows = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_kind", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("kind", "beacon_member"),
      )
      .take(CAPS.members + 1);
    if (memberRows.length > CAPS.members) truncated.push("members");
    const members = memberRows
      .slice(0, CAPS.members)
      .filter(
        (m) => m.suppressedAt === undefined && m.identityConflictOf === undefined && sameClass(m),
      );

    const edges = new Map<string, Doc<"networkEdges">>();
    for (const m of members) {
      const r = await edgesOf(ctx, args.workspaceId, m._id, CAPS.edgesPerMember);
      if (r.truncated) truncated.push(`member_edges:${m._id}`);
      for (const e of r.rows) edges.set(e._id, e);
    }
    for (const { t } of targets) {
      const r = await edgesOf(
        ctx,
        args.workspaceId,
        t.id as Id<"professionals">,
        CAPS.edgesPerTarget,
      );
      if (r.truncated) truncated.push(`target_edges:${t.id}`);
      for (const e of r.rows) edges.set(e._id, e);
    }
    // Only edges of the ACO's own data class may be used (a synthetic edge never reaches a real ACO).
    const usable = [...edges.values()].filter((e) => (e.provider === "synthetic") === synthetic);

    // People on the edges: exclude suppressed, conflicted or wrong-class ones from every path.
    const excluded = new Set<string>();
    const people = new Map<string, Doc<"professionals">>();
    for (const id of new Set(usable.flatMap((e) => [e.aId, e.bId]))) {
      const p = await ctx.db.get(id);
      if (!p || p.workspaceId !== args.workspaceId) {
        excluded.add(id);
        continue;
      }
      people.set(id, p);
      if (p.suppressedAt !== undefined || p.identityConflictOf !== undefined || !sameClass(p))
        excluded.add(id);
    }
    const paths = derivePaths({
      members: members.map((m) => m._id),
      targets: targets.map((x) => x.t),
      edges: usable.map(toPathEdge),
      excluded,
      now,
    });
    const titleOf = new Map(candidates.map((x) => [x.t.id, x.title]));
    const nameById = new Map<string, string>();
    for (const [id, p] of people) nameById.set(id, p.displayName);
    for (const m of members) nameById.set(m._id, m.displayName);
    for (const x of targets) nameById.set(x.t.id, x.person.displayName);
    const views = presentPaths(paths, {
      person: (id) => nameById.get(id) ?? null,
      targetTitle: (id) => titleOf.get(id) ?? "",
    });
    return {
      synthetic,
      valley: valleyProvider.status(),
      truncated: truncated.length > 0,
      truncatedReasons: truncated,
      memberCount: members.length,
      eligibleTargetCount: targets.length,
      counts: countPaths(views),
      paths: views,
    };
  },
});

// ---------------------------------------------------------------- dashboard

/** Dashboard reads are deliberately smaller than the per-account caps: one workspace-wide pass, never one per account. */
const OVERVIEW_CAPS = { people: 300, targets: 40, edgesPerTarget: 50, shortlist: 200 } as const;
const ITEMS_SHOWN = 3;

/**
 * People and introduction coverage across real accounts, for the dashboard. Counts are derived from the
 * same eligibility and path functions the account page uses (`eligibilityOf`, `derivePaths`), in one
 * bounded workspace-wide pass; no per-account traversal. Accounts and people are counted separately.
 * Synthetic (demonstration) people never count: only real, non-synthetic ACOs are included. When a cap
 * is reached `truncated` is true and every count is a lower bound.
 */
export const peopleOverview = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId);
    const wsId = args.workspaceId;
    const now = Date.now();
    let truncated = false;

    const externals = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_kind", (q) => q.eq("workspaceId", wsId).eq("kind", "external"))
      .take(OVERVIEW_CAPS.people + 1);
    if (externals.length > OVERVIEW_CAPS.people) truncated = true;

    const orgs = new Map<string, Doc<"organizations"> | null>();
    const orgOf = async (id: Id<"organizations">) => {
      const key = String(id);
      if (!orgs.has(key)) {
        const o = await ctx.db.get(id);
        orgs.set(key, o && o.workspaceId === wsId && !isSyntheticAcoId(o.externalId) ? o : null);
      }
      return orgs.get(key) ?? null;
    };

    type Row = {
      leaders: number;
      stakeholders: number;
      candidates: number;
    };
    const perOrg = new Map<string, Row>();
    const targets: (PathTarget & { org: string })[] = [];
    for (const p of externals.slice(0, OVERVIEW_CAPS.people)) {
      if (p.origin === "synthetic" || p.suppressedAt !== undefined) continue;
      if (p.identityConflictOf !== undefined) continue;
      const affs = await ctx.db
        .query("affiliations")
        .withIndex("by_professional", (q) => q.eq("professionalId", p._id))
        .take(10);
      for (const a of affs) {
        if (a.workspaceId !== wsId) continue;
        const org = await orgOf(a.targetOrganizationId);
        if (!org) continue;
        const claims = await ctx.db
          .query("evidenceClaims")
          .withIndex("by_affiliation", (q) => q.eq("affiliationId", a._id))
          .collect();
        const e = eligibilityOf(a, p, claims, now);
        const row = perOrg.get(String(org._id)) ?? { leaders: 0, stakeholders: 0, candidates: 0 };
        if (e.class === "verified_leadership") row.leaders += 1;
        else if (e.class === "relevant_stakeholder") row.stakeholders += 1;
        else if (e.class === "candidate") row.candidates += 1;
        perOrg.set(String(org._id), row);
        if (e.class === "verified_leadership" || e.class === "relevant_stakeholder") {
          targets.push({
            id: p._id,
            org: String(org._id),
            relevance: e.class,
            roleCategory: a.roleCategory,
          });
        }
      }
    }
    if (targets.length > OVERVIEW_CAPS.targets) truncated = true;
    const used = targets.slice(0, OVERVIEW_CAPS.targets);

    const memberRows = await ctx.db
      .query("professionals")
      .withIndex("by_workspace_kind", (q) => q.eq("workspaceId", wsId).eq("kind", "beacon_member"))
      .take(CAPS.members + 1);
    if (memberRows.length > CAPS.members) truncated = true;
    const members = memberRows
      .slice(0, CAPS.members)
      .filter(
        (m) =>
          m.suppressedAt === undefined &&
          m.identityConflictOf === undefined &&
          m.origin !== "synthetic",
      );
    const edges = new Map<string, Doc<"networkEdges">>();
    for (const m of members) {
      const r = await edgesOf(ctx, wsId, m._id, CAPS.edgesPerMember);
      if (r.truncated) truncated = true;
      for (const e of r.rows) edges.set(e._id, e);
    }
    for (const t of used) {
      const r = await edgesOf(ctx, wsId, t.id as Id<"professionals">, OVERVIEW_CAPS.edgesPerTarget);
      if (r.truncated) truncated = true;
      for (const e of r.rows) edges.set(e._id, e);
    }
    const usable = [...edges.values()].filter((e) => e.provider !== "synthetic");
    const excluded = new Set<string>();
    for (const id of new Set(usable.flatMap((e) => [e.aId, e.bId]))) {
      const p = await ctx.db.get(id);
      if (!p || p.workspaceId !== wsId || p.suppressedAt !== undefined) excluded.add(id);
      else if (p.identityConflictOf !== undefined || p.origin === "synthetic") excluded.add(id);
    }
    const paths = derivePaths({
      members: members.map((m) => m._id),
      targets: used.map(({ org: _org, ...t }) => t),
      edges: usable.map(toPathEdge),
      excluded,
      now,
    });
    const orgOfTarget = new Map(used.map((t) => [t.id, t.org]));
    const withSupported = new Set<string>();
    for (const p of paths) {
      if (p.class === "potential") continue;
      const o = orgOfTarget.get(p.targetId);
      if (o) withSupported.add(o);
    }

    // Shortlist drives the next steps: those are the accounts someone has already chosen to pursue.
    const shortlist = await ctx.db
      .query("shortlist")
      .withIndex("by_workspace_time", (q) => q.eq("workspaceId", wsId))
      .take(OVERVIEW_CAPS.shortlist);
    const researchedRows = await ctx.db
      .query("researchSummaries")
      .withIndex("by_workspace_completed", (q) => q.eq("workspaceId", wsId))
      .order("desc")
      .take(1_000);
    const researched = new Set(
      researchedRows
        .filter((r) => r.completedAt !== undefined)
        .map((r) => String(r.organizationId)),
    );
    type Item = { organizationId: Id<"organizations">; externalId: string; name: string };
    const buckets = {
      research: [] as Item[],
      leadership: [] as Item[],
      network: [] as Item[],
      review: [] as Item[],
    };
    for (const s of shortlist) {
      const org = await orgOf(s.organizationId);
      if (!org) continue;
      const item = { organizationId: org._id, externalId: org.externalId, name: org.name };
      const key = String(org._id);
      const row = perOrg.get(key);
      if (!researched.has(key)) {
        buckets.research.push(item);
        continue;
      }
      const hasPeople =
        row !== undefined ||
        (
          await ctx.db
            .query("affiliations")
            .withIndex("by_workspace_target", (q) =>
              q.eq("workspaceId", wsId).eq("targetOrganizationId", org._id),
            )
            .take(1)
        ).length > 0;
      if (!hasPeople) buckets.leadership.push(item);
      else if (row && row.leaders + row.stakeholders === 0 && row.candidates > 0)
        buckets.review.push(item);
      else if (row && row.leaders + row.stakeholders > 0 && !withSupported.has(key))
        buckets.network.push(item);
    }

    let leaders = 0;
    let stakeholders = 0;
    let accountsWithDecisionMakers = 0;
    for (const row of perOrg.values()) {
      leaders += row.leaders;
      stakeholders += row.stakeholders;
      if (row.leaders + row.stakeholders > 0) accountsWithDecisionMakers += 1;
    }
    const counts = countPaths(paths);
    const shown = (items: Item[]) => ({ count: items.length, items: items.slice(0, ITEMS_SHOWN) });
    return {
      truncated,
      /** Accounts (not people) with at least one verified leader or relevant stakeholder. */
      accountsWithDecisionMakers,
      /** Accounts (not paths) with at least one direct or one-intermediary path. */
      accountsWithSupportedPaths: withSupported.size,
      /** People (not accounts). */
      verifiedLeaders: leaders,
      relevantStakeholders: stakeholders,
      /** Paths (not accounts or people). Potential introductions are association-only and counted apart. */
      paths: counts,
      memberCount: members.length,
      next: {
        research: shown(buckets.research),
        leadership: shown(buckets.leadership),
        network: shown(buckets.network),
        review: shown(buckets.review),
      },
    };
  },
});
