# Data sources

| Source | Used for | Access |
|---|---|---|
| [OpenAlex](https://openalex.org) | Organization identity, ROR ID, location, publications and topic counts | Free. Without a key, limited by a daily allowance per IP address |
| [Europe PMC](https://europepmc.org) | Papers whose authors name the organization as their affiliation | Free |
| [NIH RePORTER](https://reporter.nih.gov) | Grants | Free. The app sends at most one request a second |
| [ClinicalTrials.gov](https://clinicaltrials.gov) | Trials sponsored by the organization | Free |
| The organization's own website | Descriptions, hiring, leadership pages | Live research only. robots.txt is respected, and only a few pages are read |
| [mirrorphysics.com](https://mirrorphysics.com) | The Axon capability catalog | Read by hand on 2026-12-25. Each entry has a URL |

No paid data, contact database or LinkedIn is used.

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
