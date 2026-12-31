# Implementation plan

Base: the audited code in [REPOSITORY_AUDIT.md](REPOSITORY_AUDIT.md). Keep the stack (Next.js, Convex, Claude); replace the healthcare domain.

| Milestone | Outcome | Status |
|---|---|---|
| M0 | Audit and gap analysis | Done |
| M1 | Pure domain: taxonomy, extraction, verification, scoring, matching, entity resolution, strategy | Done |
| M2 | Schema, authorization, local sign-in | Done |
| M3 | Public-data adapters and a labelled snapshot of at least 100 organizations | Done |
| M4 | Directory, strategies, discovery, shortlist | Done |
| M5 | Seven-agent research with resume, cancel and a spend cap | Done |
| M6 | Capability catalog, opportunities, pilot proposals | Done |
| M7 | Contacts, outreach drafts, approvals, exports | Done |
| M8 | Pipeline and agent activity | Done |
| M9 | Evaluation set, browser tests | Done |
| M10 | Documentation and final verification | Done |

What was measured and what is still untested: [EVALUATION.md](EVALUATION.md) and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

Decisions

- **Convex instead of PostgreSQL and pgvector.** The brief says to keep the existing stack unless it is a limitation. The directory is a few hundred rows, so relational scale and vector search are not needed. Similarity is TF-IDF and is labelled as lexical.
- **Claude first, OpenAI later.** The Anthropic client and spend ledger already existed. On 2026-12-31 the seven research agents moved to OpenAI. Claude stays as the paid choice for picking demos. Every agent also has a rules-only path, so no key is needed to use the app.
- **Scores are computed in code, never by a model.** A model may propose claims and wording; code decides whether they count.
