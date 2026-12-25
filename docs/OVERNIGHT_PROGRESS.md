# Overnight progress (2026-12-10): Blocks C, D, E

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Branch `feat/phase-1b-foundation`. Draft PR, not merged.

## Done
- **Bootstrap adoption path**: first verified sign-in with `BOOTSTRAP_ADMIN_EMAIL` adopts the offline placeholder-only workspace (placeholder memberships deactivated, data kept). `.convex/` untouched.
- **Block C research**: Anthropic SDK 1.19.0 (pinned), `claude-sonnet-5-5`, basic web search/fetch (5/5), pure validator with URL provenance check, deterministic need/readiness/timing scoring from verified facts (A8), Convex Workflow run with reserve/settle ledger, `$5` cap, 3-run cap, one at a time, no auto-retry on the paid step. UI Research tab.
- **Block D outreach**: validated model draft from verified facts, human edit (versioned), approval with immutable snapshot (content hash + evidence fingerprint), staleness at read, deterministic Markdown brief with copy/download. Nothing is sent.
- **Block E**: stage navigation (8 stages with real state), research/outreach tabs, empty/running/failed/inconclusive states, axe-clean, screenshots 10-16, `docs/DEMO.md`.

## Live Anthropic usage (real, local backend ledger)
| Run | ACO | Cost | Searches | Findings |
|---|---|---|---|---|
| research | A1033 Advocate Health Enterprise ACO | $0.105 | 2 | 7 (6 facts) |
| research | A2542 Baylor Scott & White Quality Alliance | $0.137 | see fixture | 7 |
| research | A4641 Mass General Brigham ACO | $0.103 | see fixture | 10 |
| drafts | the same three | about $0.007 each | 0 | 3 drafts |
Total spent per ledger: about $0.368 of $5.00; 3 of 3 real research runs used. Outputs recorded in `fixtures/research/` and `fixtures/outreach/`. No key was printed, stored in the database, or committed.

## Limitations
- Interactive Clerk sign-in, approval flow in the real UI and live "Run research" button are untested end to end (no sign-in possible overnight); covered by convex-test with simulated identities and the mocked provider.
- Facts about a parent system or CMS-wide results can count as ACO evidence (e.g. A1033 reaches 100% coverage on thin evidence). Tiers are uncalibrated. Excerpts are model-supplied.
- Research cap is exhausted (3/3); more live runs need the limit raised in code (`MAX_REAL_RESEARCH_RUNS`) by the owner.
- Approval is not exercised in the read-only preview.

## Next steps for you
1. `bunx convex dev` + `bun run dev`, sign in with the `BOOTSTRAP_ADMIN_EMAIL` account (adopts the workspace).
2. Open A1033 → Research (recorded data lives only in the preview; the live workspace holds the same three runs) → Outreach → approve.
3. See `docs/DEMO.md`.

## Ranked improvements
1. Mark facts as ACO-specific vs parent-system/CMS-wide and score only the former.
2. Machine-verify excerpts against fetched page text.
3. Calibrate tiers against outcomes; add PY2025 once the dictionary is verified.
4. Exportable PDF brief and per-stage audit view.
