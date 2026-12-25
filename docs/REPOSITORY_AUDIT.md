# Repository audit

This describes the code before the Axon work. For the current state see [ARCHITECTURE.md](ARCHITECTURE.md) and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

Subject: the code imported as commit `19c0f47`, copied unmodified from `mirror-phys-growth` at `bd03b2b` (author: Praveena Chenthooran). Audited 2026-12-25, before any Axon change. The tree hash of the import matches the upstream commit.

## What it was

A healthcare customer-discovery app ("Growth Studio") for Medicare ACOs, written as an independent prototype for Beacon Health. It contained no pharmaceutical data, no scientific sources and no Axon concepts.

| Area | Finding |
|---|---|
| Frontend | Next.js 16.5 App Router, React 19.3, plain CSS design system (`app/globals.css`, `app/design.css`, `app/motion.css`) |
| Backend | Convex 1.51 functions, database and Workflow component. No SQL database and no migrations directory: `convex/schema.ts` (594 lines, 29 tables) is the schema |
| Auth | Clerk (`proxy.ts`, `convex/auth.config.ts`), membership roles checked in `convex/lib/auth.ts` |
| AI | Anthropic SDK (`convex/lib/anthropicResearch.ts`, `convex/researchActions.ts`, `convex/outreachActions.ts`) with a spend ledger in `domain/research/budget.ts` |
| Tooling | Bun, Biome, strict TypeScript 6, Vitest, Playwright, gitleaks, GitHub Actions |
| HTTP API | Only `app/health/route.ts`. The client calls Convex functions directly |

Baseline checks on macOS arm64: typecheck pass; 706 of 706 tests pass once gitleaks 8.30.1 is installed (705 without it); Biome reports 171 warnings and no errors.

## Feature classification

| Feature | Status | Where | Notes |
|---|---|---|---|
| Workspace auth, roles, audit log | Complete, requires external configuration | `convex/lib/auth.ts`, `convex/memberships.ts`, `convex/bootstrap.ts` | Needs a Clerk app. The app cannot be opened locally without one |
| Organization directory | Complete for ACOs; missing for pharma | `convex/organizations.ts`, `app/_components/DirectoryView.tsx` | `namespace` is `v.literal("mssp")` |
| Dataset ingestion | Complete for CMS CSV; missing for science | `convex/ingestion*.ts`, `domain/roster/*`, `domain/performance/*` | No publication, grant, trial or registry adapter |
| Entity resolution | Missing | `domain/identity.ts` | Trusts the CMS ACO ID. No fuzzy or cross-source resolution |
| Acquisition strategy | Partially implemented | `domain/discovery/strategy.ts`, `convex/qualificationStrategy.ts` | One workspace strategy with CMS-specific fields. No templates |
| Discovery batches | Complete for ACOs | `convex/discovery.ts`, `domain/discovery/select.ts` | Exploration and follow-up split is a sound pattern |
| Shortlist | Complete | `convex/discovery.ts`, `app/(app)/shortlist/page.tsx` | |
| Qualification scoring | Complete for ACOs | `domain/qualification/*` | Unknown kept separate from zero, coverage kept separate from fit. Dimensions are healthcare-specific |
| Evidence verification | Partially implemented | `domain/research/verification.ts` | Excerpt presence only. No date, injection or attribution-type checks |
| Research run | Partially implemented, requires external configuration | `convex/research.ts`, `convex/researchActions.ts` | One Claude call, not separate agents. No run without a key |
| Opportunities | Partially implemented | `domain/opportunities/registry.ts`, `match.ts` | Healthcare offerings, fixed in code |
| Decision-makers | Partially implemented, requires external configuration | `convex/leadership.ts`, `domain/people/*` | Paid Sixtyfour provider, off by default |
| Warm introductions | Mock implementation | `convex/network.ts`, `domain/network/synthetic.ts` | Synthetic relationship data |
| Outreach drafts and approval | Complete, requires external configuration | `convex/outreach.ts`, `domain/outreach/*` | Drafting needs a key. Never sends |
| Discovery brief | Complete for ACOs | `domain/outreach/brief.ts`, `app/_components/BriefReport.tsx` | Copy, download and print. Not a pilot proposal |
| Agent activity | Partially implemented | `app/_components/ActivityPanel.tsx` | Run-level history, no per-agent steps |
| Pipeline / kanban | Missing | none | |
| Capability catalog | Missing | none | |
| Settings | Missing | none | |
| Fixture preview | Mock implementation | `app/dev-preview/*`, `fixtures/*` | Real CMS rows and recorded runs, read-only |
| Broken features | None found | | The untouched suite passes |

Hardcoded or mock data: `domain/network/synthetic.ts`, `domain/people/sources.ts`, `domain/opportunities/registry.ts`, and everything under `fixtures/`.

## Gap analysis

| Required by the brief | Baseline | Decision |
|---|---|---|
| Pharma/biotech/lab directory with provenance | Missing | New ingestion from OpenAlex, Europe PMC, NIH RePORTER, ClinicalTrials.gov, ROR and official websites |
| Entity resolution with human review | Missing | New |
| Four strategy templates, editable | One healthcare strategy | Replace |
| Six Axon dimensions | Healthcare dimensions | Replace the dimensions, keep the unknown/coverage semantics |
| Seven agents, resume, cancel, cost | One call | Replace, keep Convex Workflow and the spend ledger |
| Capability catalog and matching | Missing | New |
| Nine-tab workspace, pilot proposals, pipeline, settings | Missing or partial | New |
| Run without any external account | Not possible | Add a local-only sign-in and keyless mode; keep Clerk for deployments |
| Auth, roles, audit, UI kit, bounded fetch | Complete | Keep |

## What was removed, and why

The healthcare directory, CMS ingestion, ACO scoring, warm-introduction network and Sixtyfour people search are removed rather than hidden: they describe a different industry, and the introduction network used synthetic relationships that would undermine an evidence-based tool. All of it remains readable in commit `19c0f47`.
