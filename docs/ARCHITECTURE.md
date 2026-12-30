# Architecture

```mermaid
flowchart LR
  UI[Next.js pages] <--> FN
  subgraph Convex
    FN[Queries and mutations<br/>role checks, audit] <--> DB[(Database)]
    FN --> WF[Research workflow<br/>7 agents] --> DB
    WF -.-> AI[Optional model call<br/>spend cap]
  end
  WF --> REG[OpenAlex, Europe PMC,<br/>NIH RePORTER, ClinicalTrials.gov]
  WF --> WEB[The organization's<br/>own website]
  JOBS[Job board readers] --> BOARDS[Public job boards]
  JOBS --> DB
  FN --> JOBS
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
| Tools | `scripts/` | Setup, snapshot build, evaluation, checks |

## How data moves

1. **Load or ingest.** Registry records become `organizations` and `sources`. A shared registry ID, or the same name and official domain, merges automatically. Anything weaker becomes a `mergeCandidates` row for a person.
2. **Extract and verify.** Rules turn source text into `claims`, each with an exact quote. The verifier marks every claim eligible or rejected and stores why.
3. **Assess.** Eligible claims produce an `assessments` row: six dimensions, their evidence, the scoring version and a hash of the inputs.
4. **Discover.** A strategy filters and re-weights stored assessments. Changing weights never re-reads sources.
5. **Research.** One `researchRuns` row has seven `agentRuns`. See [AGENT_ARCHITECTURE.md](AGENT_ARCHITECTURE.md).
6. **Read job boards.** On request, a workflow reads the careers pages listed in `data/job-boards.json`, several at a time, and stores one `jobBoards` row per organization. It keeps jobs apart from claims, so they never change a score. A failed read keeps the last good one.
7. **Find teams.** On request, one action reads an organization's recent papers, groups the authors who publish together and stores one `teamMaps` row. It is kept apart from claims too, and a failed read keeps the last good one.
8. **Pick a demo.** `domain/examples.ts` compares what an organization's sources name with 20 public Axon sessions. On request, or as part of live research, one action also reads its recent papers and stores one `demoChecks` row. It follows the same rules as the team map: apart from claims, and a failed read keeps the last good one.
9. **Decide.** `domain/journey.ts` works out where a customer is from what is stored, so the step bar never needs its own record. `opportunities`, `proposals` and `outreachDrafts` are there for a person to edit and judge. An approval stores a hash of the exact text, and editing the text withdraws it.
10. **Run the pilot.** People type in what is ready and how each answer was marked, which makes `readiness` and `scorecards` rows, and `domain/pilot.ts` works out the score. The server refuses a change to the questions or the target after the first try starts, and a new round keeps the earlier one. Results never become claims, so they never change a fit score.
11. **Hear from the customer.** A `feedbackLinks` row holds a random token for one organization, and `/feedback/<token>` shows its current pilot questions to anyone who has the link. Their marks go into the same scorecard, and each person's answer is one `feedback` row. `domain/feedback.ts` decides whether they liked it. A message to another team can be drafted only after a pass and a good answer, and it mentions the result only if every one of them agreed to share it.
12. **Keep field notes.** Each request from a customer is one `asks` row. `domain/asks.ts` groups requests with the same words and counts each organization once.
13. **Show the video.** `domain/film.ts` turns one match, its quotes, the demo that fits and the value estimate into a two-minute timeline. The browser draws each frame, with Mirror Physics' own picture of the demo, mixes the recorded sentences in `public/film/` with music, and can save the result as a file. Nothing is uploaded or stored.

There is no migrations folder. Convex checks existing rows against `convex/schema.ts` on every deploy and refuses a schema they don't fit.

## Security

- Every workspace function calls `requireMember` first. Roles (admin, analyst, reviewer) come only from the database. A non-member is told the workspace doesn't exist.
- The feedback page is the one page open to people without an account. Its three functions take only the token. They show the organization's name, the questions, the marks and the target, and nothing else. A link stops working after 30 days or when someone closes it, and takes at most 20 answers.
- Only a reviewer can approve. One person can hold every role, as in local use. For a second pair of eyes, give the roles to different people.
- Fetches are HTTPS only, to four registry hosts, the organization's own domain or the job boards named in `data/job-boards.json`, with limits on size, time and redirects. Private and internal names are refused.
- Demo pictures load in the browser from mirrorphysics.com, without saying which page asked for them.
- Local sign-in signs a token with a key generated on your machine. The route returns 404 in a production build, when it isn't configured, and for requests that don't come from this machine.

## Decisions

| Choice | Reason |
|---|---|
| Convex rather than PostgreSQL and pgvector | It was in place and working, and the data is a few hundred organizations. It brings live queries and durable workflows |
| Lexical similarity rather than embeddings | It is only 10% of a match, needs no paid service and is easy to explain. It is labelled as lexical |
| Claude rather than OpenAI | The client and spend ledger already existed. The provider call is isolated in `convex/ai.ts` |
| Rules first, model optional | The app is useful, repeatable and free without a key |
| Agents run in order | Later agents need earlier results, and runs already take seconds |
| The video is made in the browser | No render server or cost, and it always matches the current evidence. Every sentence is recorded in advance, so no voice service is called |
| Link to Mirror Physics' demos rather than copy them | What people see is always the real session. Its pages can't be shown inside another site, so each opens in a new tab. Only a video someone downloads holds a copy, of one picture |
| No separate REST API | The UI calls typed Convex functions. A second API would duplicate the authorization checks |
