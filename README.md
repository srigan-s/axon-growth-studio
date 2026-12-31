# Axon Growth Studio

Finds drug discovery organizations that may suit [Axon](https://mirrorphysics.com), shows the public evidence for each one, and turns it into a pilot proposal and an outreach draft that a person must approve.

**This is an independent engineering demonstration. It is not a Mirror Physics product and is not affiliated with or endorsed by Mirror Physics.** It uses public information only and never sends a message.

![Overview](docs/screenshots/overview.png)

## What it does

The app has six pages, and each organization has its own workspace.

1. **Discover.** Pick one of four editable customer profiles, see how many organizations match, and get the next ten. Each batch mixes new organizations with ones worth another look. Star the ones to keep.
2. **Organizations.** 190 real companies, universities and institutes with 1,872 public sources, built from OpenAlex, Europe PMC, NIH RePORTER and ClinicalTrials.gov. Search, filter, export to CSV, add your own, and track each one from shortlist to pilot. The **Hiring** view reads their public job boards and lists open computational chemistry jobs, with the software each post names.
3. **Research.** Seven agents read registries and the organization's own website, check every quote, rescore and propose. With an OpenAI key each of the seven also uses an AI model, and code checks every answer. Runs can be cancelled, retried and resumed.
4. **Outreach.** Drafts go from review to approved to exported. Nothing is sent.
5. **Overview and Settings.** What to do next, customers' questions that wait for your answer, who is on which step of Axon's plan, what more than one customer asked for, and warm leads: recent reasons to talk, checked with Sixtyfour or shown as sample data without a key. Settings has the Axon capability catalog, data, AI budget, measured accuracy and activity log.

Inside an organization, a bar at the top shows where that customer is and the one thing to do next: **Find, Research, Plan, Send the video, They say yes, Pilot, Their feedback, Other teams.** The tabs follow the same order:

- **Fit.** Six scores computed in code. Fit is shown next to evidence coverage, and missing evidence is shown as unknown, never as zero.
- **Evidence.** Every finding with its quote, source link and checks.
- **Axon match.** Published work matched to capabilities Mirror Physics documents publicly, with what was observed, the hypothesis and the unknowns kept apart. Each match shows how its score adds up, and an estimate of hours and dollars a month that starts from labelled example numbers you replace with the team's own.
  - **Demo to show them.** At the top of this tab: up to four public Axon demos on Mirror Physics' site that fit their own work, such as a GPCR one for a team that publishes on GPCRs, each with the sentence that shows it. **Check their papers** sends an AI agent through five years of them. It searches, opens the closest ones, and gives every match a second look before it counts. You can watch it work and see what it turned down. Without an AI model, fixed rules go by the words in their papers. Every match and every message still waiting for approval links to a fitting demo too, and the video shows it.
- **Outreach.** A two-minute video made for that organization: what its public sources say, the same work with Axon, the public Axon demo that fits its papers, and what that could save in hours and dollars. Send it as a link or a file with the short message below it, which a person has to approve first. Contacts come only from a named public page or paper.
  - **Their page.** One private link for that company, made for a phone and with no account. It has their video, the Axon demo that fits, the steps on Mirror Physics' pricing page and three buttons: **Yes, let's try it**, **Not now** and **Ask a colleague**. Their answer moves the bar at the top by itself. An automated helper answers their questions from Mirror Physics' public pages, says when it doesn't know, and passes the question to you.
- **Pilot.** Opens when they say yes. It has the four things a pilot needs before it starts, a scorecard that shows whether it worked, and an 18-section proposal you can edit, export or print.
  - **Their plan.** Which step of Mirror Physics' pricing page they are on (Explore, Evaluate or Enterprise), how many days are left, and what they still need to move up. Mirror Physics publishes no prices, so one appears only after you type in what you gave them.
  - **Their feedback.** Make a private feedback page for the people who tried Axon. They mark each answer and say whether they would keep using it, with no account.
  - **Other teams.** Once they want to keep it, this shows their other teams, how Axon fits each one, who could introduce you, and drafts the first message.
- **History.** Owner, next step, stage, every change, and field notes: what the customer asked for on each call. When a second organization asks for the same thing, it says to build it once.

**How it works**, at the foot of the sidebar, defines every number, the six fit scores and the seven agents.

![Fit of one organization](docs/screenshots/qualification.png)

## Run it locally

You need Node 22.12 or later and an internet connection. You don't need an account, an API key or Docker.

```bash
npx -y bun@1.4.5 install   # exact versions from bun.lock
npm run setup   # local database, local sign-in and a workspace
npm run dev     # http://localhost:3000
```

`npm install` crashes on this dependency set with npm 10.9.9, so use the Bun command above. It doesn't install Bun on your machine.

Open the app, choose **Open the studio**, then **Load public snapshot**. The [demo script](docs/DEMO_SCRIPT.md) walks through the rest.

**On a phone.** Next to the link of a customer's page is a code. Scan it with a phone on the same Wi-Fi. `npm run dev` opens those private pages to the Wi-Fi on port 3100 (set `PHONE_PORT` to change it). The rest of the app answers this computer only. If a phone can't connect, that Wi-Fi keeps devices apart, so join both to a phone's hotspot. Anyone further away needs a hosted copy.

To research without calling any public service, turn off **Fetch fresh public sources** when you start a run. It then uses only stored records.

To start again with an empty workspace, stop the app, delete `.convex/` and `.env.local`, and run setup again.

## Optional configuration

| To get | Set on the Convex deployment |
|---|---|
| The AI agent that picks demos, free and on this computer | `npm run model`, once |
| AI in all seven research agents (without it, research uses fixed rules) | `npx convex env set OPENAI_API_KEY <key>` |
| Claude, to pick demos in place of the free model | `npx convex env set ANTHROPIC_API_KEY <key>` |
| Real warm-lead checks (without it, that list shows labelled sample data) | `npx convex env set SIXTYFOUR_API_KEY <key>` |
| A higher OpenAlex request allowance (without it, about 200 organizations a day can be researched live) | `npx convex env set OPENALEX_API_KEY <key>` |
| Real sign-in for a hosted copy | Clerk keys and a Convex deployment; see [.env.example](.env.example) |

**The free model** is Qwen3.5-4B, a small open one. It needs [llama.cpp](https://llama.app) (on a Mac, `brew install llama.cpp`) and about 4 GB of free memory, and downloads 2.8 GB the first time. After that, `npm run dev` starts it by itself. An organization takes about two minutes on a laptop, and no AI company sees their papers. Keep the lid open while it checks: a sleeping laptop stops the model, and the check ends with "took too long". The last good answer stays, and **Check again** starts over.

**OpenAI** costs money: 4 to 5 cents for each of the first runs on Eli Lilly, one of the largest companies here. With a key, research runs use GPT-6.2 Sol unless you untick **Use AI** on the Research page, within the spend and run limits in Settings (by default $5 and 10 runs). Only public text is sent. To keep the key out of your terminal's history, copy it and run `pbpaste | npx convex env set OPENAI_API_KEY`. [What each agent asks, and what code checks](docs/AGENT_ARCHITECTURE.md#what-the-ai-does).

**Claude** costs money too. With a key, it is used when you press **Check their papers**, within the same spending limit.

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

After changing what the video says, run `bun run voice` to record the new sentences. It needs uv and ffmpeg, and downloads a 350 MB voice model.

## Documentation

| Document | Covers |
|---|---|
| [Demo script](docs/DEMO_SCRIPT.md) | The 26-step walkthrough |
| [Architecture](docs/ARCHITECTURE.md) | How the parts fit together, and why |
| [Data sources](docs/DATA_SOURCES.md) | Where every record comes from |
| [Scoring methodology](docs/SCORING_METHODOLOGY.md) | The exact formulas |
| [Agent architecture](docs/AGENT_ARCHITECTURE.md) | The seven agents, the one that picks a demo, the helper on a customer's page, failures, limits and injection protection |
| [Evaluation](docs/EVALUATION.md) | Measured accuracy, including where it is weak |
| [Known limitations](docs/KNOWN_LIMITATIONS.md) | What it doesn't do or hasn't been tested |
| [Repository audit](docs/REPOSITORY_AUDIT.md) and [plan](docs/IMPLEMENTATION_PLAN.md) | What this started from and what changed |
| [Design system](docs/DESIGN_SYSTEM.md) | UI conventions |

## Credits

This started from an existing Next.js and Convex app written by another developer. Its authorization, audit, spend ledger and approval patterns are kept. The repository has no license file, so no reuse rights are granted.

In the demo video, the voice is [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) and the music is by [Sascha Ende](https://ende.app) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shortened). The picture of an Axon demo is Mirror Physics' own and is credited on screen. [Mediabunny](https://mediabunny.dev) (MPL 2.0) writes the video file.
