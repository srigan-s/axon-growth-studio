# Block L: final functional correctness and release preparation

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Independent prototype, not affiliated with Beacon Health. Base: `ce02fb2` (Block K UI integration). No paid calls, no live record changes, no Convex reset; the live migration below has **not** been run.

## 1. Global Outreach approval state
**Defect.** `OutreachHub` inferred "approved" from the absence of a draft in `overview.pending`. Drafts came from `activity` (newest 30) and `pending` from `overview` (newest 25 organizations), so a draft outside the second window displayed as Approved whatever its real state. Present since Block G, not introduced by the UI commit.

**Why not `activity`.** The state needs the evidence fingerprint, which requires full per-organization scoring (`loadEnrichment` plus `qualify`). That cost caused the Block G one-second query timeouts, and `activity` also serves other pages. A dedicated query keeps that work off them.

**Fix.** New query `workspaceViews.outreachHub` returns the newest draft of each organization with a server-computed `approval` of `approved | stale | none | unchecked`, derived through the existing `approvalState` rule (shared helper `approvalStateFor`, also used by `overview`).
- Bounds: newest 60 drafts, at most 25 organizations evaluated (`APPROVAL_CHECK_LIMIT`, `APPROVAL_DRAFT_WINDOW` in `domain/outreach/hubStatus.ts`), one approval read and one score per evaluated organization, one shared enrichment read. No per-row queries beyond that bound. Same cost profile as `overview`, which already evaluates the same 25.
- Anything not evaluated is `unchecked`: shown only under All drafts as "Status not checked", never in Approved, with a notice. A missing or unknown value maps to `unchecked` (`hubStatus`).
- Workspace isolation: `requireMember`, workspace-indexed reads, and a per-row check that the organization belongs to the workspace.
- `overview` keeps its behaviour and adds `outreachCoverage {checked, truncated}`; when truncated, the Drafted and Approved tiles are labelled "(latest N)" so a bounded count is not presented as a workspace total.
- Limitation: drafts of organizations beyond the 25 newest show "Status not checked" in the hub; open one to see its true state (per-organization view is exact).

## 2. Research run allowance 5 to 10
- `MAX_REAL_RESEARCH_RUNS` is now 10 (`domain/research/budget.ts`). The $5 budget (`HARD_BUDGET_LIMIT_MICROS`), per-run search/fetch limits, reservations (970,000 micros per run), one-run-at-a-time, 30-day duplicate guard and uncertain-charge settlement are untouched.
- The code uses `min(stored limit, constant)`, so the stored `aiBudget.realRunsLimit` of the existing workspace (5) must be raised with the existing owner-only internal mutation `research:setRunLimit` (clamped to the constant, never lowers, never touches spend, reservations, runs started or the dollar limit, idempotent). Tests: `convex/runLimit.test.ts` (5/5 with $0.749776 spent to 10, repeat is a no-op, lowering and over-cap are refused, spend and reservations preserved, stored value above the cap clamps on read).
- Dollars still bind first: at about $0.19 per run observed (Block I) ten runs fit; a run reserves $0.97 before it starts, so a workspace with less than that available is blocked regardless of the allowance.

### Live migration (NOT executed; needs explicit owner authorization)
Preconditions: local Convex running with the new code synced (`bunx convex dev` pushes it; without it the mutation clamps at 5).
```
bunx convex data aiBudget                      # read-only: note workspaceId, realRunsStarted, realRunsLimit, spentMicros
bunx convex run research:setRunLimit '{"workspaceId":"<workspace id>","limit":10}'
```
Expected: `{ "changed": true, "realRunsLimit": 10 }`. Running it again returns `{ "changed": false, "realRunsLimit": 10 }`. Only `aiBudget.realRunsLimit` and `updatedAt` change; `spentMicros`, `reservedMicros`, `realRunsStarted` (5), `limitMicros` (5,000,000), runs, drafts and approvals are unchanged. No model call is made.

## 3. Budget messaging
Remaining dollars are the primary figure everywhere; runs are secondary ("3 of 10 runs"). `domain/research/availability.ts` (`restrictionsOf`) lists every active restriction separately: **Monetary budget exhausted**, **Budget held for a run in progress** (reservations), **Research run allowance reached**, **Another research run is in progress** (concurrency). `budgetStatus` returns them and `canStart` is also false while a run is in progress. Start refusals now carry a `code` (`budget_exhausted`, `run_allowance_exhausted`, `run_in_progress`, `recently_researched`, `not_active`) and the organization page titles the refusal by it. The stale "overnight limit" wording is gone and no allowance number is hard-coded in the UI (the preview fixture sets its allowance to its recorded runs to demonstrate the exhausted gate). Enforcement is unchanged.

## 4. Research summary backfill
**Deferred.** Discovery selection, research counts and `loadOrgContext` fall back to the newest runs for organizations without a summary row, and the workspace has far fewer than 60 runs. One gap was real: `beginRun`'s 30-day duplicate guard read only the summary row, and the three Block C runs predate the summary table (Block H), so a repeat paid run on those accounts was not guarded. Fixed in code (organization's own newest runs are consulted when no summary exists; regression test added), so no live migration is needed. `research:backfillSummaries` stays available, additive and idempotent, and was not run.

## Validation
See the handoff report: typecheck, Vitest (new `convex/outreachHub.test.ts`, `tests/hubStatus.test.ts`, `tests/availability.test.ts`, extended runLimit/research/discovery tests), 10 targeted Playwright tests, secret scan. Lint: 170 warnings, 0 errors (unchanged). The clean-clone gate was not run.
