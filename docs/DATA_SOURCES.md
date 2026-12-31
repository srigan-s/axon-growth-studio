# Data sources

| Source | Used for | Access |
|---|---|---|
| [OpenAlex](https://openalex.org) | Organization identity, ROR ID, location, publications, most common topics, topic counts, who publishes together and what their papers name | Free. Without a key, limited by a daily allowance per IP address |
| [Europe PMC](https://europepmc.org) | Papers whose authors name the organization as their affiliation | Free |
| [NIH RePORTER](https://reporter.nih.gov) | Grants | Free. The app sends at most one request a second |
| [ClinicalTrials.gov](https://clinicaltrials.gov) | Trials sponsored by the organization | Free |
| The organization's own website | Descriptions, hiring, leadership pages | Live research only. robots.txt is respected, and only a few pages are read |
| Public job boards: the organization's careers site, Workday, Greenhouse, Lever, Ashby and Workable | Open computational chemistry jobs | Free. Read on request. robots.txt is respected |
| [Sixtyfour](https://docs.sixtyfour.ai) | Warm leads: hiring, funding, new leaders, tool spending and relevant people | Paid, optional. 1 credit an organization. Without a key, labelled sample data |
| [mirrorphysics.com](https://mirrorphysics.com) | The Axon capability catalog | Read by hand on 2026-12-25. Each entry has a URL |
| Mirror Physics' [use case examples](https://www.mirrorphysics.com/use-case-examples) and home page | The public Axon demos suggested to each organization and shown in its video | Each one opened and read by hand on 2026-12-30. The pictures load from that site. The only copy is the one inside a video someone downloads |
| Mirror Physics' home, company, [security](https://www.mirrorphysics.com/security), integrations, [pricing](https://www.mirrorphysics.com/pricing) and use case pages | The helper's answers and the three plan steps on a customer's page | Read by hand on 2026-12-30. Each answer links to its page, and the steps are in `domain/plans.ts` |
| [Mirror Physics' blog](https://mirrorphysics.substack.com) and pricing page | Published Axon test results quoted in the demo video | Read by hand on 2026-12-28. Each quote has its post, date and limit in `domain/published.ts` |

Everything except Sixtyfour is free, and Sixtyfour is used only if you set a key.

## What goes to OpenAI

Nothing, unless `OPENAI_API_KEY` is set. Then a research run sends public text only: up to 12 papers, grants or trials for each agent that reads, website pages, the registry record, the score with its reasons and the draft message. It asks OpenAI not to store the answers. Contacts, notes and what customers type are never sent.

## Warm leads

With `SIXTYFOUR_API_KEY` set, "Find warmer leads" sends the name, website and location of up to ten prospects to Sixtyfour. Nothing else leaves the app. Results can include LinkedIn profile links. Any email address or phone number in a reply is dropped before saving.

Without a key, the answers are made up from the organization's name so the feature can be shown. They are labelled as sample data, name no real person, event or page, and are replaced once a key is set.

Warmth is stored apart from sources, claims and contacts. It never reaches scoring, drafts, proposals or the CSV export.

## Demos to show

`domain/examples.ts` lists 20 Axon sessions that Mirror Physics shares publicly, with what each one is about, the work it shows and the tools it ran. Two others on its site are left out: one no longer opens, and one covers another topic than its title.

**Check their papers** gets an organization's papers from the last five years in OpenAlex: all of them if there are up to 1,000, otherwise the newest 200 plus the newest 200 on each of two lists of topics. Live research does the same if the last check is over a week old. Data sets count too, because OpenAlex lists them as publications.

**With an AI model**, [an agent](AGENT_ARCHITECTURE.md#the-agent-that-picks-a-demo) searches those papers and the sources stored here, apart from trials, and opens up to 24 of them. For each demo it picks, the title, link, date and exact words of the paper are kept. So are its searches and the papers it opened, to show how it got there.

**Without one**, or until it has looked, a demo is picked by fixed rules from the words in papers and grants:

- A demo on GPCRs comes first if even one source names them. Next is the kind of drug that most of their sources name: antibodies, peptides, nucleic acid drugs or small molecules.
- One paper that names an antibody, peptide or nucleic acid drug isn't enough, unless it also names the work the demo shows. Small molecules alone are never enough, because nearly everyone works on them.
- A demo that shows their work on something else is called a general example.
- Trials don't count. Many name a kind of drug only to exclude patients who already had it. Headings and menu items don't count either, and the same words on several pages count once.
- The sentence shown comes from a source with the subject in its title if there is one, because a mention in the text can be a passing one.
- Of the papers it checks, only those that name GPCRs or design work, such as docking or property prediction, count. One that only names a kind of drug is usually about patients.

With only the stored sources, the rules give 188 of the 190 organizations a suggestion.

Either way, suggestions are stored apart from claims and never change a fit score.

## What customers leave behind

A customer's page keeps when it was opened, the answer, the questions and a random value that tells one browser from another. It asks for no name or email address and stores no network address. Someone can still type a name into a question, so treat what people write there as private.

All of it stays apart from sources and claims, and never changes a fit score.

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
