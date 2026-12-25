# Block I: final live research, end-to-end validation, feature freeze

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Independent prototype, not affiliated with Beacon Health. Run on 2026-12-10 against the local Convex deployment and real workspace. Nothing was sent externally; the draft is pending human review.

## Preflight (before any paid call)
- Branch and `origin/feat/phase-1b-foundation` were identical (2bc6dbe); tree clean; local Convex (3210) and `bun run dev` (3000) left running and untouched.
- Ledger before: limit $5.000000, spent 367,730 micros ($0.36773), reserved 0, runs 3/3. Reservation per research run 970,000 micros; per outreach draft 90,000 micros (20,000 input + 5,000 output tokens at list price).
- Exposure check: 2 x 970,000 + 90,000 = 2,030,000 micros against 4,632,270 remaining. Sufficient; the reservations are sequential, so peak reserved was 970,000.
- **Cap change (owner-authorized, 3 to 5).** `MAX_REAL_RESEARCH_RUNS` is now 5 in `domain/research/budget.ts`. The code uses `min(stored limit, constant)`, so the stored `aiBudget.realRunsLimit` also had to be raised: new owner-only internal mutation `research:setRunLimit` (clamped to the constant, never lowers, never touches spend, reservations, runs started or the $ limit; test in `convex/runLimit.test.ts`). It was run once. Result: 5 allowed, 5 started, cap exhausted again.

### Settlement behavior (from the code, `convex/research.ts`, `researchActions.ts`, `outreach.ts`, `outreachActions.ts`)
| Case | Charged | Reservation |
|---|---|---|
| Research succeeded | actual usage, rounded up | released |
| Research failed, usage known | actual usage | released |
| Research failed, ambiguous (timeout/5xx, `billingUncertain`) | max(usage, full 970,000) | released |
| Workflow ended without settling (crash) | full 970,000 | released by `onWorkflowComplete` |
| Outreach succeeded | actual usage | released |
| Outreach draft rejected by validation | actual usage; draft not saved | released |
| Outreach provider error, definitive (4xx) | 0 | released |
| Outreach provider error, ambiguous (5xx/408/network) | full 90,000 | released |
| Outreach action interrupted (process dies mid-call) | **nothing settles; reservation stays and blocks the next AI call** | residual: needs manual reconciliation. Not hit here. |

### researchSummaries compatibility path and backfill
`loadResearchState` and `loadOrgContext` read the per-organization summary row; for organizations without one they fall back to the newest 60 runs. The workspace has 5 research runs in total (well under 60), and every new run writes its summary row through `noteRunSummary` (confirmed: the inbox and lists show both new accounts). `research:backfillSummaries` is additive (`noteRunSummary` only inserts or moves forward), idempotent, touches no research, approval or ledger record and needs no paid call, but it is **not necessary** here, so it was **not run**. No record changes from it.

## Results
Strategy: established VBC, 15,000+ assigned beneficiaries (PY2024), earned savings, differentiated VBC, 10 per batch, 70/30. Batch `m974q5ew...` surfaced 10 accounts (7 exploration after 3 follow-up slots had no candidate and were redistributed). No model calls in discovery or review.

| | A1001 PBACO Holding, LLC | A4604 Caravan Collaborative Pathways |
|---|---|---|
| Status / duration | completed, 28.4 s | completed, 16.4 s |
| Tool calls (provider-reported) | 2 searches, 1 fetch | 3 searches, 0 fetches |
| Tokens | 66,733 in / 4,095 out | 64,719 in / 2,158 out |
| Settled cost | 194,416 micros ($0.194) | 181,018 micros ($0.181) |
| Findings | 9 (8 facts, 1 inference), 6 distinct URLs | 5 (4 facts, 1 inference), 6 distinct URLs |
| Verified after refetch | 7 of 10 source rows | 4 of 7 source rows |
| Eligible facts | 2 (f6 network scale and management agreement; f8 PY2025 earnings, timing) | 1 (f1 Definitive Healthcare size ranking) |
| Coverage | 50 to **60** | 50 to 50 |
| Observed fit (range) | 70 (35-85) to **67 (40-80)** | 70 (35-85), unchanged |
| Disposition | Research required (still below the 70% coverage minimum) | Research required |
| Timing | Unknown to 50 (one source group, not corroborated) | Unknown |
| Need, Readiness | still Unknown | still Unknown |
| Capability matches | Referral management: indicative (CMS data only). AWV, quality gap closure, transitions: context only | Referral management: indicative. AWV, quality gap closure: context only |

**Why evidence was excluded.** A1001: f1 (Zynix AI partnership for post-discharge follow-up and AWV) and f9 could not be retrieved (Business Wire blocks automated fetches), so they cannot count; f2, f3, f4, f5 (House Ways and Means testimony, KLAS ranking) were verified but the attribution rule left them "unresolved" (likely because the text uses the short name "PBACO"; not changed, attribution is policy); f7 (hiring filings) is a low-confidence third-party aggregator. A4604: f2, f3, f4 describe the Caravan Health sponsor model, not this ACO, so attribution is "unresolved"; f2 and f5 were also not retrievable; f5 is a low-confidence inference. Evidence coverage was not forced up. Verification used `scripts/verify-run.ts` (free public GETs, rows appended as method `refetch` through `research:recordChecks`; nothing overwritten).

**Reading the result honestly.** The most relevant A1001 signal (a recent AI partnership for AWV and post-discharge outreach) is both real-looking and unverifiable by the machine, and it points to an existing vendor, so it argues for a "complement and ask" conversation, not a pitch. A1001 also reports strong PY2024 quality results, so quality-gap need is not established. A4604 is centrally run by a sponsor (Caravan, now part of CVS per a secondary source), so the buyer may be the sponsor, not the ACO.

Suggested discovery questions are stored with each run (A1001: how manual is the fraud-attestation and claims-integrity workflow; which care-coordination gaps remain after the Zynix rollout; what drives the PY2025 savings change. A4604: how participants submit clinical and quality data to the ACO and where manual steps remain).

### Outreach draft (one, A1001)
Chosen because it has two eligible, verified, direct facts and the stronger scale; A4604 has one. Draft v1 (model, 6,612 micros / $0.0066), subject "A question about referral coordination across PBACO's network", with placeholders, hedged ("only a hypothesis; I have no organization-specific evidence"), no claim of affiliation, ROI or pain point, and it deliberately does not use the earnings-decline fact. Approval state: none. **Pending your review; nothing sent.** Earlier drafts (3) and approvals are untouched.

### Defect found and fixed during this block
`outreach:loadDraftInput` passed the model every non-low-confidence finding, including ineligible and unverified ones, and research-opportunity prose citing them (it would have handed the model the unverified Zynix claim); the draft validator also accepted claims from ineligible findings. Now facts are limited to eligible findings, opportunities to those whose findings are all eligible, and `factText` to eligible findings (so manual edits are validated against the same set). Four existing outreach tests needed fixtures with eligible evidence; one new test proves an ineligible run causes no provider call and no charge.

## Budget after the block
Spent 749,776 micros ($0.749776): +194,416 +181,018 +6,612 = +382,046 micros ($0.382). The estimate was about $0.238; actual was 1.6x higher (the two runs averaged $0.188 versus $0.115 in earlier runs; the estimate was a small-sample extrapolation). Remaining $4.250224; reserved 0; runs 5/5. No further paid operation is authorized.

## Validation
- Discovery, review and shortlist remain free of model calls (no research or provider call occurs in `discovery:*`; the only paid operations were the two authorized runs and one draft).
- Duplicate protection: `research:operatorStart` for A1001 returned "researched within the last 30 days"; with the cap at 5/5 any other organization is refused with `run_limit_reached`.
- Existing records preserved: researched orgs A1033, A2542, A4641 unchanged (coverage/eligible counts as before); 3 prior drafts; approvals 0 before and after; review marks untouched (inbox counts: 8 new, 1 saved, 1 escalated, set by the owner); shortlist unchanged by this block.
- New research appears in Discovery inbox (freshness "recent", 0 days), Prospects list (research counts), Shortlist (A1001 `researched: true`) and the organization research workspace (`research:listForOrganization`).
- Signed-in browser walkthrough of the real data was **not** performed by this session; checks above are against the same Convex queries the pages use.
