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
6. **Decide.** `opportunities`, `proposals` and `outreachDrafts` are there for a person to edit and judge. An approval stores a hash of the exact text, and editing the text withdraws it.

There is no migrations folder. Convex checks existing rows against `convex/schema.ts` on every deploy and refuses a schema they don't fit.

## Security

- Every workspace function calls `requireMember` first. Roles (admin, analyst, reviewer) come only from the database. A non-member is told the workspace doesn't exist.
- Only a reviewer can approve. One person can hold every role, as in local use. For a second pair of eyes, give the roles to different people.
- Fetches are HTTPS only, to four registry hosts or the organization's own domain, with limits on size, time and redirects. Private and internal names are refused.
- Local sign-in signs a token with a key generated on your machine. The route returns 404 in a production build, when it isn't configured, and for requests that don't come from this machine.

## Decisions

| Choice | Reason |
|---|---|
| Convex rather than PostgreSQL and pgvector | It was in place and working, and the data is a few hundred organizations. It brings live queries and durable workflows |
| Lexical similarity rather than embeddings | It is only 10% of a match, needs no paid service and is easy to explain. It is labelled as lexical |
| Claude rather than OpenAI | The client and spend ledger already existed. The provider call is isolated in `convex/ai.ts` |
| Rules first, model optional | The app is useful, repeatable and free without a key |
| Agents run in order | Later agents need earlier results, and runs already take seconds |
| No separate REST API | The UI calls typed Convex functions. A second API would duplicate the authorization checks |
