# Data sources

| Source | Used for | Access |
|---|---|---|
| [OpenAlex](https://openalex.org) | Organization identity, ROR ID, location, publications, topic counts and who publishes together | Free. Without a key, limited by a daily allowance per IP address |
| [Europe PMC](https://europepmc.org) | Papers whose authors name the organization as their affiliation | Free |
| [NIH RePORTER](https://reporter.nih.gov) | Grants | Free. The app sends at most one request a second |
| [ClinicalTrials.gov](https://clinicaltrials.gov) | Trials sponsored by the organization | Free |
| The organization's own website | Descriptions, hiring, leadership pages | Live research only. robots.txt is respected, and only a few pages are read |
| Public job boards: the organization's careers site, Workday, Greenhouse, Lever, Ashby and Workable | Open computational chemistry jobs | Free. Read on request. robots.txt is respected |
| [Sixtyfour](https://docs.sixtyfour.ai) | Warm leads: hiring, funding, new leaders, tool spending and relevant people | Paid, optional. 1 credit an organization. Without a key, labelled sample data |
| [mirrorphysics.com](https://mirrorphysics.com) | The Axon capability catalog | Read by hand on 2026-12-25. Each entry has a URL |
| [Mirror Physics' blog](https://mirrorphysics.substack.com) and pricing page | Published Axon test results quoted in the demo video | Read by hand on 2026-12-28. Each quote has its post, date and limit in `domain/published.ts` |

Everything except Sixtyfour is free, and Sixtyfour is used only if you set a key.

## Warm leads

With `SIXTYFOUR_API_KEY` set, "Find warmer leads" sends the name, website and location of up to ten prospects to Sixtyfour. Nothing else leaves the app. Results can include LinkedIn profile links. Any email address or phone number in a reply is dropped before saving.

Without a key, the answers are made up from the organization's name so the feature can be shown. They are labelled as sample data, name no real person, event or page, and are replaced once a key is set.

Warmth is stored apart from sources, claims and contacts. It never reaches scoring, drafts, proposals or the CSV export.

## Open jobs

`data/job-boards.json` says where each of the 190 organizations lists its jobs. It was put together by hand and by script on 2026-12-28. The Hiring view in Organizations reads those boards when you press "Check again".

| | Organizations |
|---|---|
| Job board can be read | 87 |
| Careers page exists, but can't be read automatically | 56 |
| No careers page found | 36 |
| Site refuses automatic readers | 11 |

- A job counts as **computational chemistry** or **related science** by its title, using the rules in `domain/jobs.ts`. The rules were checked against 17,168 real job titles.
- Software is listed only when the job post names it. The quote shown is copied from the post.
- An organization whose board can't be read is shown as unknown, never as "not hiring".
- Only the job itself is stored: title, place, date, link, software named and one quote. Recruiter names aren't.
- Jobs are kept apart from sources and claims, and never change a fit score.

On 2026-12-28, 37 of the 190 had a computational chemistry job open.

## Other teams

"Find its teams" on the Pilot tab reads an organization's newest 200 papers from the last three years on the drug discovery topics in `domain/sources/openalex.ts`, one or two requests in all. `domain/teams.ts` then groups the authors who work there:

- People who publish together more than chance would suggest are one team (Louvain grouping). A paper with fewer authors is a stronger link. Papers with more than 30 of the organization's authors are ignored.
- A team needs at least three people and two papers. It is shown only if a paper names work that Axon is documented to cover.
- Someone "could introduce you" if they have published with a person on the other team. Their name links to that paper.
- 178 of the 190 organizations have a paper record. The other 12 are shown as unknown.
- Only counts, the introducers' names and links are stored. Teams never change a fit score.

**How well it works.** For 30 pharma companies, teams were worked out from the older half of the papers and checked against the newer half (2026-12-28). Of the people who published together in the newer half, 60% were already on the same team. Chance alone would give 12%.

## The snapshot

`data/snapshot.json` was built from the live services on 2026-12-25 with `bun run snapshot`: 190 organizations and 1,872 sources from 814 requests.

| Provider | Sources |
|---|---|
| OpenAlex | 1,513 |
| ClinicalTrials.gov | 265 |
| Europe PMC | 65 |
| NIH RePORTER | 29 |

| Type | Organizations |
|---|---|
| Biotech | 44 |
| Pharma | 42 |
| Academic institution | 29 |
| AI drug discovery | 24 |
| Contract research | 17 |
| Software | 16 |
| Research institute | 13 |
| Other company | 5 |

- **The organizations were chosen, not sampled.** `scripts/curation.ts` lists the starting names. One is kept only if a registry returned usable evidence; 24 were dropped because none did.
- Text is cut to the sentences the app quotes. It has no contact names or email addresses.
- 161 are prospects. The other 29 rank lower and are left out of strategies by default: 18 sell discovery software (possible competitors), 5 are shown on Mirror Physics' homepage (existing association) and 6 are out of scope.
- One status was corrected by hand after the build. Exscientia is out of scope because it [became a Recursion subsidiary in November 2024](https://ir.recursion.com/news-releases/news-release-details/recursion-and-exscientia-two-leaders-ai-drug-discovery-space).

## What is stored for each source

Provider and record ID, URL, title, publication date, retrieval date, text, and how the source relates to the organization (lead author, contributing author, sponsor or owner). A source with no such link can't support a claim.

"Size" in the directory means publication volume (under 100, 100 to 2,000, over 2,000 works), not headcount.

## Contacts

A contact needs a name, a role and a public page that shows them. A paper's author is labelled as possibly having moved. If nothing is found, the app says so. It never guesses names or email addresses.
