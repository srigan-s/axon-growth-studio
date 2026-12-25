import { classifyEligibility, type Eligibility } from "../people/eligibility";
import type { AssociationType, Strength } from "./types";

/**
 * The labelled synthetic network scenario (D33, plan 2.8 worked example). Fictional people only. It mirrors
 * `fixtures/people/synthetic-v2.json` (a test asserts they agree) and is loaded only for synthetic ACOs by
 * `network.loadSynthetic`, through the same edge validation as manual entry. Dates are relative to the load
 * time so a freshly loaded scenario is always current.
 */
export const SYNTHETIC_LABEL =
  "SYNTHETIC TEST DATA. Fictional people and sources, not Beacon's real network.";

export type SyntheticPerson = {
  id: string;
  name: string;
  kind: "beacon_member" | "external";
  profileUrl?: string;
};
export type SyntheticTarget = {
  personId: string;
  employer: string;
  title: string;
  claims: {
    claimType: "identity" | "role" | "affiliation" | "responsibility";
    sourceKind: "first_party" | "official" | "provider" | "third_party";
    verification: "verified" | "not_checked";
    url: string;
    ageDays: number;
  }[];
};
export type SyntheticEdge = {
  a: string;
  b: string;
  kind: "relationship" | "association";
  strength?: Strength;
  associationType?: AssociationType;
  evidenceUrl?: string;
  note?: string;
  /** A reviewer-confirmed tie in the fixture (the loader attributes it to the fixture, not to a user). */
  confirmed?: boolean;
};

export const SYNTHETIC_PEOPLE: SyntheticPerson[] = [
  {
    id: "BM-1",
    kind: "beacon_member",
    name: "Riley Sampleton",
  },
  {
    id: "BM-2",
    kind: "beacon_member",
    name: "Jordan Fixturewell",
  },
  {
    id: "T-exec",
    kind: "external",
    profileUrl: "https://www.linkedin.com/in/synthetic-avery-testwell",
    name: "Avery Testwell",
  },
  {
    id: "T-med",
    kind: "external",
    name: "Morgan Placeholder",
  },
  {
    id: "T-cand",
    kind: "external",
    profileUrl: "https://www.linkedin.com/in/synthetic-devon-samplerton",
    name: "Devon Samplerton",
  },
  {
    id: "X-1",
    kind: "external",
    name: "Pat Intermediate",
  },
  {
    id: "X-2",
    kind: "external",
    name: "Lee Associate",
  },
];

export const SYNTHETIC_TARGETS: SyntheticTarget[] = [
  {
    personId: "T-exec",
    employer: "Synthetic Demo ACO",
    title: "ACO Executive",
    claims: [
      {
        claimType: "responsibility",
        sourceKind: "first_party",
        verification: "verified",
        url: "https://www.demo-aco.example/leadership",
        ageDays: 47,
      },
    ],
  },
  {
    personId: "T-med",
    employer: "Synthetic Demo ACO",
    title: "Medical Director",
    claims: [
      {
        claimType: "responsibility",
        sourceKind: "first_party",
        verification: "verified",
        url: "https://www.demo-aco.example/leadership",
        ageDays: 47,
      },
    ],
  },
  {
    personId: "T-cand",
    employer: "Synthetic Demo ACO",
    title: "Director of Performance and Analytics",
    claims: [
      {
        claimType: "role",
        sourceKind: "provider",
        verification: "not_checked",
        url: "https://www.linkedin.com/in/synthetic-devon-samplerton",
        ageDays: 47,
      },
    ],
  },
];

export const SYNTHETIC_EDGES: SyntheticEdge[] = [
  {
    a: "BM-1",
    b: "T-med",
    kind: "relationship",
    strength: "strong",
    note: "Synthetic: co-presented at a fictional conference in 2026.",
    confirmed: true,
  },
  {
    a: "BM-2",
    b: "X-1",
    kind: "relationship",
    strength: "strong",
    note: "Synthetic: former colleagues at a fictional firm.",
    confirmed: true,
  },
  {
    a: "X-1",
    b: "T-exec",
    kind: "relationship",
    strength: "strong",
    note: "Synthetic: served on a fictional committee together.",
    confirmed: true,
  },
  {
    a: "BM-1",
    b: "T-exec",
    kind: "relationship",
    strength: "connected",
  },
  {
    a: "BM-1",
    b: "X-2",
    kind: "relationship",
    strength: "strong",
    note: "Synthetic: neighbors in a fictional mentoring group.",
    confirmed: true,
  },
  {
    a: "X-2",
    b: "T-exec",
    kind: "association",
    associationType: "board_service",
    evidenceUrl: "https://news.demo-press.example/board-roster",
  },
];

/**
 * The one place the synthetic scenario's targets are classified: the production `classifyEligibility` over the
 * target's claims at `now`. The backend loader, the decision-maker list and the introduction preview all rely
 * on this, so a person cannot be a candidate in one view and a path target in another.
 */
export function syntheticTargetEligibility(t: SyntheticTarget, now: number): Eligibility {
  const person = SYNTHETIC_PEOPLE.find((x) => x.id === t.personId);
  return classifyEligibility(
    {
      title: t.title,
      reviewState: "unreviewed",
      hasProfileKey: !!person?.profileUrl,
      suppressed: false,
      identityConflictUnresolved: false,
      claims: t.claims.map((c) => ({
        claimType: c.claimType,
        sourceKind: c.sourceKind,
        verification: c.verification,
        url: c.url,
        checkedAt: now - c.ageDays * 86_400_000,
      })),
    },
    now,
  );
}
