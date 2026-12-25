# Implementation plan

Base: the audited code in [REPOSITORY_AUDIT.md](REPOSITORY_AUDIT.md). Keep the stack (Next.js, Convex, Claude); replace the healthcare domain.

| Milestone | Outcome | Status |
|---|---|---|
| M0 | Audit and gap analysis | Done |
| M1 | Pure domain: taxonomy, extraction, verification, scoring, matching, entity resolution, strategy | Planned |
| M2 | Schema, authorization, local sign-in | Planned |
| M3 | Public-data adapters and a labelled snapshot of at least 100 organizations | Planned |
| M4 | Directory, strategies, discovery, shortlist | Planned |
| M5 | Seven-agent research with resume, cancel and a spend cap | Planned |
| M6 | Capability catalog, opportunities, pilot proposals | Planned |
| M7 | Contacts, outreach drafts, approvals, exports | Planned |
| M8 | Pipeline and agent activity | Planned |
| M9 | Evaluation set, browser tests | Planned |
| M10 | Documentation and final verification | Planned |

Decisions

- **Convex instead of PostgreSQL and pgvector.** The brief says to keep the existing stack unless it is a limitation. The directory is a few hundred rows, so relational scale and vector search are not needed. Similarity is TF-IDF and is labelled as lexical.
- **Claude instead of OpenAI.** The Anthropic client and spend ledger already existed. Every agent also has a rules-only path, so no key is needed to use the app.
- **Scores are computed in code, never by a model.** A model may propose claims; the verifier decides whether they count.
