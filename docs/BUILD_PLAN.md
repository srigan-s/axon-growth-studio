# Phased implementation backlog

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Do not implement until user reviews baseline. One vertical slice per phase; each gate requires test evidence, changed files, assumptions, blockers and explicit approval to advance. No auto-commit/push/deploy or credentials changes. Branch per phase; parallel worktrees only after contracts stable. Independent acceptance review after implementation; do not claim test success without actual output.

| Phase | Tasks in dependency order | Acceptance gate |
|---|---|---|
| 0 | PRD, decisions, source metadata, registry/rubric, architecture, contracts, threat/eval/UI specs | review proposed defaults; identify unresolved gates |
| 1a | source spike, exact headers/version IDs, sample rows, join audit, manifest, package compatibility | COMPLETE, conditionally accepted 2026-12-09; evidence in DATA_SOURCES; no fabricated data |
| 1a.1 | specification reconciliation per review decisions D14-D22; dictionary field mapping | AUTHORIZED; DECISIONS records applied decisions and open items; user accepts remaining contradiction resolutions |
| 1b.0 | isolated technology compatibility spike outside the source tree | AUTHORIZED; results in DECISIONS (executed checks only); exact pins approved by user |
| 1b.1 | application foundation, roster-only slice: pinned dependencies and lockfile, Next/React/Convex scaffold, local config, Clerk auth and server-side membership/roles, canonical organization and source-snapshot schemas, verified 2026 roster parser, staging and atomic activation, idempotent import, rejected-record report, prospect directory and evidence inspector, tests and offline gate | NOT AUTHORIZED; requires explicit user approval; acceptance tests below |
| 1b.2 | PY2024/PY2025 performance, participants, AIP/PSS ingestion; per-dataset-year parsers and unit-conversion tests | after 1b.1 and outstanding dictionaries (DECISIONS O1, O2) |
| 2 | registry, versioned policies, score/coverage/ranking, suppression, catalog matches, goldens | deterministic known results, unknown finance, suppression, stale evidence, rationale |
| 3a | workflow state, adapter fixture, budgets, stale-worker guards, retry/cancel behavior on native Workflow/Workpool (D22), run inspector | fault tests pass without network; no uncontrolled tools |
| 3b | select provider/model, web evidence, structured extraction, semantic review, live bounded eval; MA adapter after ACO | config budget, source/provider tests, grounding results, partial recovery; MA contract joins independently verified |
| 4 | contacts, draft generation, clause review, immutable approvals, export and briefs, manual outcomes | no send tools; role/suppression/edit/correction races tested; actual export demo |
| 5 | cohesive UI, responsive/accessible states, E2E journeys, design review | keyboard/contrast checks, no fake metrics, Playwright happy and blocked paths |
| 6 | held-out eval, threat review, fault injection, dependency/secret scans, runbook, demo | report observed scores/counts, residual risks, gate green; no production-certification claim |

## Phase 1b.1 acceptance tests (proposed; dataset-specific tests belong to their phase)
1. Pinned roster fixture: row count 511 and `aco_id` uniqueness; fixture carries the source SHA-256 and contains no contact columns.
2. Import count reconciliation: rows read = accepted + rejected + duplicate, mutually exclusive.
3. Repeated import of identical bytes creates no duplicate organizations and returns the existing snapshot.
4. Concurrent activation of two staged snapshots: exactly one becomes active; the other fails with CONFLICT.
5. Interrupted import (failure mid-stage) leaves the previous active snapshot active and queryable.
6. Malformed and unsupported values: invalid ID, bad date, unknown flag value, extra/missing columns, BOM, blank row produce rejected records or a failed import, never zeros.
7. Contact-field exclusion: no contact column appears in stored records, logs, error messages or fixtures.
8. Duplicate names with different IDs remain separate canonical organizations (A2599/A2600 pattern).
9. Organization name changes under a stable ID append to name history (A1026 pattern) without creating a new organization.
10. Server-side authorization: unauthenticated, no membership, wrong role (admin import only; analyst; reviewer) each denied; roles from membership not client input; multiple roles honored.
11. Cross-workspace resource access returns NOT_FOUND for every public function.
12. Offline quality gate (`bun run gate`) passes with no network: frozen lockfile install, format, lint, strict typecheck, unit, backend integration, offline fixtures, secret scan.
Out of scope: qualification engine, live research agent, outreach generation, external model calls.

## Phase 1b.0 record
The isolated spike lives outside the repository (see DECISIONS for commands and outcomes). It is throwaway code; nothing from it is imported into the application.

## Gate contract
`bun run gate` proposed: frozen lockfile install in CI, format check, lint, strict typecheck, unit, backend integration, offline provider fixtures, relevant Playwright tests, secret scan and dependency audit (document exceptions). Establish actual commands in Phase 1b. Keep live eval separate and opt-in. No skipping failed checks without explicit written decision. Every task includes plan, scope, test cases, implementation, diff, independent acceptance and documentation update.
