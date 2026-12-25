import { SYNTHETIC_TARGETS } from "../../domain/network/synthetic";
import { classifyEligibility } from "../../domain/people/eligibility";
import type { PeopleViewData, PersonView, RunView } from "./peopleView";

/**
 * Synthetic people for the fixture preview. Every person is fictional (origin "synthetic") and eligibility
 * is produced by the same `classifyEligibility` the backend uses, from claims shaped like a real run's.
 * Nothing here is stored, and it is never presented as a real relationship.
 */
export type PeoplePreviewVariant = "full" | "empty" | "running" | "failed" | "partial" | "off";

const DAY = 86_400_000;

export function syntheticPeople(
  acoName: string,
  site: string,
  variant: PeoplePreviewVariant,
  now: number,
): PeopleViewData {
  const claim = (
    id: string,
    over: Partial<PersonView["claims"][number]> &
      Pick<PersonView["claims"][number], "verification">,
  ): PersonView["claims"][number] => ({
    claimId: id,
    claimType: "responsibility",
    sourceKind: "first_party",
    url: site,
    domain: new URL(site).hostname,
    excerpt: "",
    reviewerRationale: null,
    checkedAt: now - 3 * DAY,
    confirmedBy: null,
    ...over,
  });
  /** Claims and title for a person who is also a network target come from the shared scenario. */
  const scenario = (personId: string, excerpt: string) => {
    const t = SYNTHETIC_TARGETS.find((x) => x.personId === personId);
    if (!t) throw new Error(`synthetic target ${personId} is not in the shared scenario`);
    return {
      title: t.title,
      claims: t.claims.map((c, i) =>
        claim(`${personId}-${i + 1}`, {
          claimType: c.claimType,
          sourceKind: c.sourceKind,
          verification: c.verification,
          url: c.url,
          domain: new URL(c.url).hostname,
          excerpt,
          checkedAt: now - c.ageDays * DAY,
        }),
      ),
    };
  };
  const person = (
    id: string,
    name: string,
    title: string,
    employer: string,
    claims: PersonView["claims"],
    extra: Partial<PersonView> = {},
  ): PersonView => {
    const e = classifyEligibility(
      {
        title,
        reviewState: "unreviewed",
        hasProfileKey: claims.some((c) => c.sourceKind === "provider"),
        suppressed: false,
        identityConflictUnresolved: extra.identityConflict === true,
        claims: claims.map((c) => ({
          claimType: c.claimType,
          sourceKind: c.sourceKind,
          verification: c.verification,
          url: c.url,
          checkedAt: c.checkedAt,
          ...(c.confirmedBy ? { confirmedBy: c.confirmedBy, confirmedAt: c.checkedAt } : {}),
        })),
      },
      now,
    );
    return {
      professionalId: `pro-${id}`,
      affiliationId: `aff-${id}`,
      displayName: name,
      title,
      employer,
      reviewState: "unreviewed",
      origin: "synthetic",
      identityConflict: false,
      eligibility: e.class,
      reasons: e.reasons,
      claims,
      ...extra,
    };
  };
  const people: PersonView[] =
    variant === "full" || variant === "partial"
      ? [
          ...[
            [
              "1",
              "Avery Testwell",
              "T-exec",
              "Avery Testwell, ACO Executive, leads the accountable care organization.",
            ],
            [
              "2",
              "Morgan Placeholder",
              "T-med",
              "Morgan Placeholder, Medical Director, is listed among the ACO's leadership.",
            ],
          ].map(([id, name, personId, excerpt]) => {
            const s = scenario(personId as string, excerpt as string);
            return person(id as string, name as string, s.title, acoName, s.claims);
          }),
          person(
            "3",
            "Devon Samplerton",
            "Director of Performance and Analytics",
            "Synthetic Parent Health",
            [
              claim("c3", {
                claimType: "identity",
                sourceKind: "provider",
                verification: "reviewer_confirmed",
                confirmedBy: "reviewer",
                reviewerRationale:
                  "Profile title matches the one listed on the parent organization's page.",
                url: "https://www.linkedin.com/in/synthetic-devon-samplerton",
                domain: "www.linkedin.com",
              }),
            ],
          ),
          person("4", "Riley Fixture", "Chief Operating Officer", acoName, [
            claim("c4", {
              claimType: "role",
              verification: "verified",
              checkedAt: now - 500 * DAY,
              excerpt: "Riley Fixture, Chief Operating Officer.",
            }),
          ]),
        ]
      : [];
  const run = (status: RunView["status"], over: Partial<RunView> = {}): RunView => ({
    runId: `run-${status}`,
    status,
    provider: "fixture",
    creditTenths: 0,
    reservedTenths: 0,
    errorCode: null,
    counts: null,
    startedAt: now - 3 * DAY,
    completedAt: now - 3 * DAY,
    ...over,
  });
  const runs: RunView[] =
    variant === "full"
      ? [run("completed", { counts: { leads: 4, accepted: 4, rejected: 0 } })]
      : variant === "running"
        ? [run("running", { completedAt: null, startedAt: now - 20_000 })]
        : variant === "failed"
          ? [
              run("failed", {
                provider: "sixtyfour_company_intelligence",
                errorCode: "unavailable",
                creditTenths: 5,
                reservedTenths: 5,
              }),
            ]
          : variant === "partial"
            ? [
                run("partial", {
                  provider: "sixtyfour_company_intelligence",
                  errorCode: "timed_out",
                  creditTenths: 5,
                }),
              ]
            : [];
  return {
    syntheticOrganization: variant !== "off",
    people,
    runs,
    budget:
      variant === "off"
        ? { liveEnabled: false, limitTenths: 0, spentTenths: 0, reservedTenths: 0 }
        : {
            liveEnabled: true,
            limitTenths: 100,
            spentTenths: variant === "full" ? 0 : 5,
            reservedTenths: 0,
          },
    now,
  };
}
