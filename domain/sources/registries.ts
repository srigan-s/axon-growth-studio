import { z } from "zod";
import { normalizeName } from "../entity";
import type { HttpClient } from "./http";
import type { AdapterResult, RawContact, RawSource } from "./types";

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);
const RELEVANT =
  '"molecular docking" "virtual screening" "computational chemistry" "molecular dynamics" "structure-based drug design" "computer-aided drug design" cheminformatics "in silico"';

const EpmcResult = z.object({
  id: z.string(),
  source: z.string(),
  doi: z.string().optional(),
  title: z.string(),
  abstractText: z.string().optional(),
  firstPublicationDate: z.string().optional(),
  authorList: z
    .object({
      author: z.array(
        z.object({
          fullName: z.string().optional(),
          firstName: z.string().optional(),
          lastName: z.string().optional(),
          authorAffiliationDetailsList: z
            .object({
              authorAffiliation: z.array(z.object({ affiliation: z.string().optional() })),
            })
            .optional(),
        }),
      ),
    })
    .optional(),
});

/** Europe PMC full-affiliation search: covers organizations that have no OpenAlex record. */
export async function getEuropePmc(http: HttpClient, orgName: string): Promise<AdapterResult> {
  const name = orgName.replace(/["\\]/g, "").replace(/\s*\([^)]*\)\s*$/, "");
  const query = `AFF:"${name}" AND (docking OR "virtual screening" OR "molecular dynamics" OR "computational chemistry" OR "structure-based" OR ADMET OR "free energy" OR "machine learning" OR inhibitor) AND FIRST_PDATE:[2020-01-01 TO 2100-01-01]`;
  const data = z
    .object({ hitCount: z.number(), resultList: z.object({ result: z.array(z.unknown()) }) })
    .parse(
      await http.json(
        `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&resultType=core&pageSize=25&sort=P_PDATE_D%20desc`,
      ),
    );
  const sources: RawSource[] = [];
  const contacts: RawContact[] = [];
  const wanted = normalizeName(name);
  for (const raw of data.resultList.result) {
    const parsed = EpmcResult.safeParse(raw);
    if (!parsed.success) continue;
    const r = parsed.data;
    const authors = r.authorList?.author ?? [];
    const affiliated = authors.map((a) =>
      (a.authorAffiliationDetailsList?.authorAffiliation ?? []).some((x) =>
        ` ${normalizeName(x.affiliation ?? "")} `.includes(` ${wanted} `),
      ),
    );
    if (!affiliated.some(Boolean)) continue;
    const lead = affiliated[0] || affiliated.at(-1);
    const title = r.title.replace(/<[^>]+>/g, "").trim();
    const url = r.doi
      ? `https://doi.org/${r.doi}`
      : `https://europepmc.org/article/${r.source}/${r.id}`;
    sources.push({
      externalId: `${r.source}:${r.id}`,
      provider: "europepmc",
      sourceType: "publication",
      title,
      content: clip(
        (r.abstractText ?? "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
        6000,
      ),
      url,
      publishedAt: r.firstPublicationDate ?? null,
      attribution: lead ? "lead" : "contributing",
    });
    const senior = authors.at(-1);
    if (affiliated.at(-1) && senior?.lastName && senior.firstName) {
      contacts.push({
        name: `${senior.firstName} ${senior.lastName}`,
        role: "Senior author",
        basis: "authorship",
        sourceUrl: url,
        sourceTitle: title,
        seenOn: r.firstPublicationDate ?? null,
      });
    }
  }
  return { sources, contacts, found: data.hitCount };
}

const NihProject = z.object({
  appl_id: z.number(),
  project_num: z.string(),
  project_title: z.string(),
  abstract_text: z.string().nullish(),
  award_amount: z.number().nullish(),
  project_start_date: z.string().nullish(),
  project_end_date: z.string().nullish(),
  organization: z.object({ org_name: z.string().nullish() }).nullish(),
  principal_investigators: z
    .array(z.object({ full_name: z.string().nullish(), is_contact_pi: z.boolean().nullish() }))
    .nullish(),
});

export async function getNihGrants(
  http: HttpClient,
  orgName: string,
  today: string,
): Promise<AdapterResult> {
  const name = orgName.replace(/\s*\([^)]*\)\s*$/, "");
  const data = z
    .object({ meta: z.object({ total: z.number() }), results: z.array(z.unknown()) })
    .parse(
      await http.json("https://api.reporter.nih.gov/v2/projects/search", {
        criteria: {
          org_names: [name],
          include_active_projects: true,
          exclude_subprojects: true,
          advanced_text_search: {
            operator: "or",
            search_field: "projecttitle,abstracttext",
            search_text: RELEVANT,
          },
        },
        include_fields: [
          "ApplId",
          "ProjectNum",
          "ProjectTitle",
          "AbstractText",
          "AwardAmount",
          "ProjectStartDate",
          "ProjectEndDate",
          "Organization",
          "PrincipalInvestigators",
        ],
        limit: 25,
        sort_field: "project_start_date",
        sort_order: "desc",
      }),
    );
  const sources: RawSource[] = [];
  const contacts: RawContact[] = [];
  const seen = new Set<string>();
  for (const raw of data.results) {
    const parsed = NihProject.safeParse(raw);
    if (!parsed.success) continue;
    const p = parsed.data;
    // RePORTER matches organization names loosely, so the returned name is checked again.
    if (normalizeName(p.organization?.org_name ?? "") !== normalizeName(name)) continue;
    const core = p.project_num.replace(/^\d/, "").replace(/-.*$/, "");
    if (seen.has(core)) continue;
    seen.add(core);
    const url = `https://reporter.nih.gov/project-details/${p.appl_id}`;
    const end = day(p.project_end_date);
    sources.push({
      externalId: String(p.appl_id),
      provider: "nih_reporter",
      sourceType: "grant",
      title: p.project_title,
      content: clip((p.abstract_text ?? "").replace(/\s+/g, " ").trim(), 6000),
      url,
      publishedAt: day(p.project_start_date),
      attribution: "owner",
      awardUsd: p.award_amount ?? null,
      startsOn: day(p.project_start_date),
      active: !!end && end >= today,
    });
    const pi =
      p.principal_investigators?.find((x) => x.is_contact_pi) ?? p.principal_investigators?.[0];
    if (pi?.full_name)
      contacts.push({
        name: pi.full_name.replace(/\s+/g, " ").trim(),
        role: "NIH principal investigator",
        basis: "grant_pi",
        sourceUrl: url,
        sourceTitle: p.project_title,
        seenOn: day(p.project_start_date),
      });
  }
  return { sources, contacts, found: sources.length };
}

const Study = z.object({
  protocolSection: z.object({
    identificationModule: z.object({ nctId: z.string(), briefTitle: z.string() }),
    statusModule: z.object({
      overallStatus: z.string().optional(),
      startDateStruct: z.object({ date: z.string().optional() }).optional(),
    }),
    sponsorCollaboratorsModule: z
      .object({ leadSponsor: z.object({ name: z.string() }).optional() })
      .optional(),
    descriptionModule: z.object({ briefSummary: z.string().optional() }).optional(),
    designModule: z.object({ phases: z.array(z.string()).optional() }).optional(),
  }),
});
const ACTIVE = new Set([
  "RECRUITING",
  "NOT_YET_RECRUITING",
  "ACTIVE_NOT_RECRUITING",
  "ENROLLING_BY_INVITATION",
]);

/** Partial registry dates ("2025-03") are padded so they stay comparable. */
const fullDate = (d: string | undefined) => (d ? (d.length === 7 ? `${d}-01` : d) : null);

export async function getTrials(http: HttpClient, orgName: string): Promise<AdapterResult> {
  const name = orgName.replace(/["\\]/g, "").replace(/\s*\([^)]*\)\s*$/, "");
  const data = z
    .object({ totalCount: z.number().optional(), studies: z.array(z.unknown()) })
    .parse(
      await http.json(
        `https://clinicaltrials.gov/api/v2/studies?query.lead=${encodeURIComponent(name)}&filter.overallStatus=${[...ACTIVE].join("%7C")}&pageSize=40&countTotal=true&sort=StartDate:desc&fields=NCTId,BriefTitle,LeadSponsorName,OverallStatus,StartDate,Phase,BriefSummary`,
      ),
    );
  const sources: RawSource[] = [];
  for (const raw of data.studies) {
    const parsed = Study.safeParse(raw);
    if (!parsed.success) continue;
    const s = parsed.data.protocolSection;
    if (
      normalizeName(s.sponsorCollaboratorsModule?.leadSponsor?.name ?? "") !== normalizeName(name)
    )
      continue;
    const start = fullDate(s.statusModule.startDateStruct?.date);
    sources.push({
      externalId: s.identificationModule.nctId,
      provider: "clinicaltrials",
      sourceType: "trial",
      title: s.identificationModule.briefTitle,
      content: clip((s.descriptionModule?.briefSummary ?? "").replace(/\s+/g, " ").trim(), 2500),
      url: `https://clinicaltrials.gov/study/${s.identificationModule.nctId}`,
      publishedAt: start,
      attribution: "sponsor",
      startsOn: start,
      active: ACTIVE.has(s.statusModule.overallStatus ?? ""),
      phase: s.designModule?.phases?.at(-1) ?? null,
    });
  }
  return { sources, contacts: [], found: sources.length };
}
