import { SYNTHETIC_ACO_PREFIX } from "../../domain/people/identity";
import type { LeadershipProvider } from "../../domain/people/provider";

/**
 * Test double for the Sixtyfour adapter (D33). It answers ONLY for synthetic ACOs (`SYN-*` ids that can
 * never be real CMS ids), returns fictional people, and costs nothing. It never runs for a real ACO.
 */
export const fixtureProvider: LeadershipProvider = {
  async discover(input) {
    if (!input.organization.externalId.startsWith(SYNTHETIC_ACO_PREFIX)) {
      return { ok: false, code: "not_configured", billing: { kind: "none" } };
    }
    const site = input.organization.reportingUrl ?? "https://www.demo-aco.example/leadership";
    return {
      ok: true,
      jobId: `fixture-${input.idempotencyKey.slice(0, 40)}`,
      billing: { kind: "known", tenths: 0 },
      rejectedLeads: 0,
      droppedContactFields: 0,
      leads: [
        {
          name: "Avery Testwell",
          title: "ACO Executive",
          organization: input.organization.name,
          profileUrl: "https://www.linkedin.com/in/synthetic-avery-testwell",
          sourceUrls: [site],
        },
        {
          name: "Morgan Placeholder",
          title: "Medical Director",
          organization: input.organization.name,
          sourceUrls: [site],
        },
        {
          name: "Devon Samplerton",
          title: "Director of Performance and Analytics",
          organization: "Synthetic Parent Health",
          profileUrl: "https://www.linkedin.com/in/synthetic-devon-samplerton",
          sourceUrls: ["https://www.linkedin.com/in/synthetic-devon-samplerton"],
        },
      ],
    };
  },
};
