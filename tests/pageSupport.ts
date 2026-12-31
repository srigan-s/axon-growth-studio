import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { asUser, identity, ingest, newTest, paper, seed, type T } from "./convexSupport";

/** Everything here is invented. A match is what a video is made about, and a page needs a video. */
export const addMatch = (
  t: T,
  {
    workspaceId,
    organizationId,
  }: { workspaceId: Id<"workspaces">; organizationId: Id<"organizations"> },
  capabilityKey = "docking",
) =>
  t.run(async (ctx) => {
    const source = await ctx.db
      .query("sources")
      .withIndex("by_org_key", (q) => q.eq("organizationId", organizationId))
      .first();
    if (!source) throw new Error("No source");
    return ctx.db.insert("opportunities", {
      workspaceId,
      organizationId,
      capabilityKey,
      title: "Invented match",
      score: 71,
      confidence: "medium",
      documentation: "documented",
      observed: [
        {
          statement: "They dock molecules.",
          excerpt: "Molecular docking with AutoDock Vina was used for triage.",
          ref: "S1",
          sourceKey: source.key,
        },
      ],
      problem: "Our private guess about their problem",
      plausibility: "Plausible",
      integration: "Invented",
      unknowns: [],
      validate: [],
      review: "hypothesis",
      updatedAt: 0,
    });
  });

export async function setupCustomer() {
  const t = newTest();
  const workspaceId = await seed(t, { ana: ["analyst"], rev: ["reviewer"], other: [] });
  const { orgs } = await ingest(t, workspaceId, [
    { identity: identity("Fixture Bio"), sources: [paper(1)] },
    { identity: identity("Second Bio"), sources: [paper(2)] },
  ]);
  const org = orgs.find((o) => o.name === "Fixture Bio");
  const second = orgs.find((o) => o.name === "Second Bio");
  if (!org || !second) throw new Error("No organization");
  const one = { workspaceId, organizationId: org._id };
  const two = { workspaceId, organizationId: second._id };
  await addMatch(t, one);
  const ana = asUser(t, "ana");
  return {
    t,
    ana,
    one,
    two,
    workspaceId,
    row: async (id = org._id) => {
      const found = await t.run((ctx) => ctx.db.get(id));
      if (!found) throw new Error("No organization");
      return found;
    },
    said: () => ana.query(api.pages.forOrg, one),
    open: async () => {
      await ana.action(api.pages.open, { ...one, capabilityKey: "docking" });
      const { page } = await ana.query(api.pages.forOrg, one);
      if (!page) throw new Error("No page");
      return page;
    },
  };
}
