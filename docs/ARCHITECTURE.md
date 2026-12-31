# Architecture

```mermaid
flowchart LR
  UI[Next.js pages] <--> FN
  THEIRS[A customer's private page<br/>video, answer, helper, feedback] <-->|token in the link| FN
  subgraph Convex
    FN[Queries and mutations<br/>role checks, audit] <--> DB[(Database)]
    FN --> WF[Research workflow<br/>7 agents] --> DB
    DEMO[Demo agent] --> DB
  end
  WF --> REG[OpenAlex, Europe PMC,<br/>NIH RePORTER, ClinicalTrials.gov]
  WF --> WEB[The organization's<br/>own website]
  WF -.-> OAI[OpenAI, with a key<br/>and a spend cap]
  JOBS[Job board readers] --> BOARDS[Public job boards]
  JOBS --> DB
  FN --> JOBS
  FN --> DEMO
  DEMO --> REG
  DEMO -.-> LLM[Small model on this computer,<br/>or Claude with a key]
  SNAP[data/snapshot.json] --> FN
  DOM[domain/<br/>extraction, verification,<br/>scoring, matching, proposals]
  FN --- DOM
  WF --- DOM
```

| Layer | Folder | Job |
|---|---|---|
| Rules | `domain/` | Pure TypeScript with no database or clock, so results are repeatable |
| Source adapters | `domain/sources/` | Registry and website readers behind one bounded HTTP client |
| Backend | `convex/` | Schema, authorization, workflow, spend ledger |
| UI | `app/` | Pages subscribe to live queries, so progress appears without refreshing |
| Tools | `scripts/` | Setup, opening private pages on a phone, snapshot build, evaluation, checks |

## How data moves

1. **Load or ingest.** Registry records become `organizations` and `sources`. A shared registry ID, or the same name and official domain, merges automatically. Anything weaker becomes a `mergeCandidates` row for a person.
2. **Extract and verify.** Rules turn source text into `claims`, each with an exact quote. The verifier marks every claim eligible or rejected and stores why.
3. **Assess.** Eligible claims produce an `assessments` row: six dimensions, their evidence, the scoring version and a hash of the inputs.
4. **Discover.** A strategy filters and re-weights stored assessments. Changing weights never re-reads sources.
5. **Research.** One `researchRuns` row has seven `agentRuns`. See [AGENT_ARCHITECTURE.md](AGENT_ARCHITECTURE.md).
6. **Read job boards.** On request, a workflow reads the careers pages listed in `data/job-boards.json`, several at a time, and stores one `jobBoards` row per organization. It keeps jobs apart from claims, so they never change a score. A failed read keeps the last good one.
7. **Find teams.** On request, one action reads an organization's recent papers, groups the authors who publish together and stores one `teamMaps` row. It is kept apart from claims too, and a failed read keeps the last good one.
8. **Pick a demo.** On request, or as part of live research, one action gets an organization's papers from the last five years. An AI agent (`domain/demoAgent.ts`) looks through them for work that one of 20 public Axon sessions also shows. Its picks are kept in one `demoChecks` row and its steps in one `demoTrails` row. Without a model, or before it has looked, `domain/examples.ts` goes by the words in the sources. It follows the same rules as the team map: apart from claims, and a failed read keeps the last good one. See [the agent](AGENT_ARCHITECTURE.md#the-agent-that-picks-a-demo).
9. **Decide.** `domain/journey.ts` works out where a customer is from what is stored, so the step bar never needs its own record. `opportunities`, `proposals` and `outreachDrafts` are there for a person to edit and judge. An approval stores a hash of the exact text, and editing the text withdraws it.
10. **Run the pilot.** People type in what is ready and how each answer was marked, which makes `readiness` and `scorecards` rows, and `domain/pilot.ts` works out the score. The server refuses a change to the questions or the target after the first try starts, and a new round keeps the earlier one. Results never become claims, so they never change a fit score.
11. **Hear from the customer.** A `feedbackLinks` row holds a random token for one organization, and `/feedback/<token>` shows its current pilot questions to anyone who has the link. Their marks go into the same scorecard, and each person's answer is one `feedback` row. `domain/feedback.ts` decides whether they liked it. A message to another team can be drafted only after a pass and a good answer, and it mentions the result only if every one of them agreed to share it.
12. **Keep field notes.** Each request from a customer is one `asks` row. `domain/asks.ts` groups requests with the same words and counts each organization once.
13. **Show the video.** `domain/film.ts` turns one match, its quotes, the demo that fits and the value estimate into a two-minute timeline. The browser draws each frame, with Mirror Physics' own picture of the demo, mixes the recorded sentences in `public/film/` with music, and can save the result as a file. Nothing is uploaded or stored.
14. **Give a customer their page.** A `companyPages` row holds a random token for one organization, and `/for/<token>` shows its video, the demo that fits, the plan and three buttons. Each browser that opens it is one `pageVisits` row, with its answer. `convex/lib/pages.ts` decides what the page may show and how an answer moves the stage. The first visit counts as contacted, and a yes opens the pilot. One yes is enough, and a "don't ask again" counts only if nobody else at the company said otherwise. Neither that nor "Not now" undoes a pilot that one of us recorded. A preview counts for nothing.
15. **Answer their questions.** `domain/asking.ts` matches a question to one of the answers written in `domain/answers.ts`. Each question is one `pageQuestions` row. When no answer fits, the row waits for a person, whose reply then shows on that page. See [the helper](AGENT_ARCHITECTURE.md#the-helper-on-a-customers-page).
16. **Follow their plan.** A `planSteps` row holds the day a customer began a step, and the price someone gave them. `domain/plans.ts` counts the days and works out what is still needed from the pilot's own results. Starting Enterprise marks the organization as won.

There is no migrations folder. Convex checks existing rows against `convex/schema.ts` on every deploy and refuses a schema they don't fit.

## Security

- Every workspace function calls `requireMember` first. Roles (admin, analyst, reviewer) come only from the database. A non-member is told the workspace doesn't exist.
- Two pages are open to people without an account, and the token in the link is what lets them in.
  - A company's page (`/for/`) shows its name, its own public words, the time and money estimate, the demo and the plan. It never holds scores, contacts, notes or prices. A random value kept in the browser tells visitors apart, and each sees only their own answer and questions. It closes after 90 days or when someone closes it, and takes at most 100 visitors and 60 questions, 20 from one visitor.
  - The feedback page (`/feedback/`) shows the organization's name, the questions, the marks and the target, and nothing else. It closes after 30 days or when someone closes it, and takes at most 20 answers.
- What a customer types is stored and shown as plain text. It is never run, sent to a model or used as evidence.
- Run locally, the app answers this computer only. `scripts/phone.mjs` opens the two private pages to the Wi-Fi. It passes on requests for those pages, their files and their live updates, and answers "not found" to everything else, including sign-in. Live updates reach the database, which checks every call as it does for the app.
- Only a reviewer can approve. One person can hold every role, as in local use. For a second pair of eyes, give the roles to different people.
- Fetches are HTTPS only, to four registry hosts, the organization's own domain or the job boards named in `data/job-boards.json`, with limits on size, time and redirects. Private and internal names are refused.
- Demo pictures load in the browser from mirrorphysics.com, without saying which page asked for them.
- Local sign-in signs a token with a key generated on your machine. The route returns 404 in a production build, when it isn't configured, and for requests that don't come from this machine.

## Decisions

| Choice | Reason |
|---|---|
| Convex rather than PostgreSQL and pgvector | It was in place and working, and the data is a few hundred organizations. It brings live queries and durable workflows |
| Lexical similarity rather than embeddings | It is only 10% of a match, needs no paid service and is easy to explain. It is labelled as lexical |
| OpenAI for the seven agents, Claude as the paid choice for demos | The first key at hand was OpenAI's, and the demo agent was already written for Claude. Each provider has one file, `convex/lib/openai.ts` and `convex/lib/claude.ts`, and both use the same spend ledger |
| Rules first, AI on top | The app is useful, repeatable and free without a key. With one, an answer that fails a check changes nothing |
| An agent for demos, not for scores | A paper often gives only the name of a receptor and never says GPCR, and a list of words can't know that. A wrong demo costs little and a person sees the proof. A score has to come out the same every time |
| A small open model on this computer | It is free, needs no account and keeps the papers here. The same agent runs on Claude with a key |
| Agents run in order | Later agents need earlier results, and runs already take seconds |
| The video is made in the browser | No render server or cost, and it always matches the current evidence. Every sentence is recorded in advance, so no voice service is called |
| Link to Mirror Physics' demos rather than copy them | What people see is always the real session. Its pages can't be shown inside another site, so each opens in a new tab. Only a video someone downloads holds a copy, of one picture |
| The helper picks a written answer rather than writing one | It can't invent a price or a promise in front of a customer, needs no paid service, and links each answer to its page |
| A code for the same Wi-Fi rather than a public tunnel | A phone in the room can open the page without an account or a third party. A customer elsewhere needs a hosted copy |
| No separate REST API | The UI calls typed Convex functions. A second API would duplicate the authorization checks |
