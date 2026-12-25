# Axon Growth Studio

Finds drug discovery organizations that may suit [Axon](https://mirrorphysics.com), shows the public evidence for each one, and turns it into a pilot proposal and an outreach draft that a person must approve.

**This is an independent engineering demonstration. It is not a Mirror Physics product and is not affiliated with or endorsed by Mirror Physics.** It uses public information only and never sends a message.

![Overview](docs/screenshots/overview.png)

## What it does

1. **Directory.** 190 real companies, universities and institutes with 1,872 public sources, built from OpenAlex, Europe PMC, NIH RePORTER and ClinicalTrials.gov. Search, filter, sort, export to CSV, add your own, review possible duplicates.
2. **Strategies.** Four editable starting points that define a good customer. Preview the matches before saving.
3. **Discovery batches.** Each batch mixes organizations not shown before with ones worth another look.
4. **Qualification.** Six scores computed in code. Fit is shown next to evidence coverage, and missing evidence is shown as unknown, never as zero.
5. **Research.** Seven agents read registries and the organization's own website, check every quote, rescore and propose. Runs can be cancelled, retried and resumed.
6. **Opportunities and pilots.** Observed workflows are matched to capabilities Mirror Physics documents publicly, then written up as an 18-section pilot proposal you can edit, export or print.
7. **Contacts and outreach.** Contacts come only from a named public page or paper. Drafts go from draft to review to approved to exported. Nothing is sent.
8. **Pipeline and activity.** 14 stages, agent runs, costs, evaluation results and an audit trail.

![Qualification of one organization](docs/screenshots/qualification.png)

## Run it locally

You need Node 22.12 or later and an internet connection. You don't need an account, an API key or Docker.

```bash
npx -y bun@1.4.5 install   # exact versions from bun.lock
npm run setup   # local database, local sign-in and a workspace
npm run dev     # http://localhost:3000
```

`npm install` crashes on this dependency set with npm 10.9.9, so use the Bun command above. It doesn't install Bun on your machine.

Open the app, choose **Open the studio**, then **Load public snapshot**. The [demo script](docs/DEMO_SCRIPT.md) walks through the rest.

To research without calling any public service, turn off **Fetch fresh public sources** when you start a run. It then uses only stored records.

To start again with an empty workspace, stop the app, delete `.convex/` and `.env.local`, and run setup again.

## Optional configuration

| To get | Set on the Convex deployment |
|---|---|
| A language model that also reads papers (rules always run) | `npx convex env set ANTHROPIC_API_KEY <key>` |
| A higher OpenAlex request allowance | `npx convex env set OPENALEX_API_KEY <key>` |
| Real sign-in for a hosted copy | Clerk keys and a Convex deployment; see [.env.example](.env.example) |

The model is off unless you pick it for a run, and is limited by the spend and run caps in Settings (by default $5 and 10 runs).

## Checks

```bash
npm run typecheck
npm run lint
npm test                          # unit and backend tests
npx playwright install chromium
npm run e2e                       # the whole demo in a browser, in its own empty workspace
npm run build                     # needs the Clerk and Convex variables in .env.example
```

These need [Bun](https://bun.sh) 1.4.5: `bun run gate` (everything above plus a secret scan, which needs gitleaks 8.30.1), `bun run evaluate` and `bun run snapshot`. Without Bun installed, prefix them with `npx -y`, as in `npx -y bun@1.4.5 run evaluate`.

## Documentation

| Document | Covers |
|---|---|
| [Demo script](docs/DEMO_SCRIPT.md) | The 16-step walkthrough |
| [Architecture](docs/ARCHITECTURE.md) | How the parts fit together, and why |
| [Data sources](docs/DATA_SOURCES.md) | Where every record comes from |
| [Scoring methodology](docs/SCORING_METHODOLOGY.md) | The exact formulas |
| [Agent architecture](docs/AGENT_ARCHITECTURE.md) | The seven agents, failures, limits and injection protection |
| [Evaluation](docs/EVALUATION.md) | Measured accuracy, including where it is weak |
| [Known limitations](docs/KNOWN_LIMITATIONS.md) | What it doesn't do or hasn't been tested |
| [Repository audit](docs/REPOSITORY_AUDIT.md) and [plan](docs/IMPLEMENTATION_PLAN.md) | What this started from and what changed |
| [Design system](docs/DESIGN_SYSTEM.md) | UI conventions |

## Credits

Built on Growth Studio by Praveena Chenthooran (`mirror-phys-growth`), whose design system, authorization, audit, spend ledger and approval patterns are kept. The repository has no license file, so no reuse rights are granted.
