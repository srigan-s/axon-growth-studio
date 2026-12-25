# Demo evidence pack (Block N.3)

> **MVP-era material.** It predates V2 (decision-maker discovery, introduction paths, configurable strategy, hiring signals, notes) and describes the MVP scoring and ranking (tiers, lower-bound ordering), which D34, D35 and D48 replaced. For the current demo procedure see [DEV_SETUP.md](DEV_SETUP.md).

Prepared 2026-12-11 on branch `feat/phase-1b-foundation` against the local Convex deployment and the
user's signed-in session. Every number below was read from the workspace (Convex CLI, read-only) or
captured from the authenticated app. Nothing was fabricated, back-filled or edited. Screenshots (1920x1080)
are in `e2e-live/artifacts/screens/` (git-ignored; regenerate with the live suite).

## How each claim was verified
| Method | Covers |
|---|---|
| **Live browser, signed out** (`e2e-live/landing.spec.ts`, 3 tests) | landing, sign-in links, protected routes and deep links, no workspace data on the landing page |
| **Live browser, signed in** (`workspace`, `prepare`, `capture`, `brief`, `paid` specs) | intro, all pages, all tabs of six organizations, shortlist additions, one paid research run, brief copy/download/print |
| **Convex CLI, read-only** | counts, run costs, usage, findings, assessments, budget before and after |
| **Code reading** (not executed live) | why Top opportunities read "hypothesis only" and why a Mercy draft could not be generated (both since corrected) |
| **Unit tests** (`convex/outreach.test.ts`, 309 Vitest tests passing at the last full run) | draft versioning, approval binding, staleness |

## A. Product narrative
**Problem.** A healthcare-software vendor selling to Medicare ACOs cannot tell which of 511 organizations
deserve scarce discovery-call time, and public web research is easy to over-claim from.
**User.** A seller or account strategist at that vendor (here framed for Beacon Health's acquisition use
case; the app is an independent prototype and says so on every screen).
**Lifecycle.** Discover (deterministic, CMS-only, no AI cost) -> shortlist -> bounded AI research
(reserved, capped, audited) -> evidence checked independently -> transparent qualification (observed
fit, evidence coverage, disposition) -> opportunities mapped to a public capability registry with an
evidence-strength label -> evidence-grounded draft -> human approval bound to that draft and evidence ->
discovery brief to copy, download or print. Nothing is sent; there is no CRM, email or LinkedIn path.
**Value of the handoff.** A seller leaves with an account story in which every sentence is labelled as
established, indicative, context only or hypothesis, plus questions to ask rather than claims to make.

## B. Workspace readiness (final, after preparation)
| Page | Content now | Added by this pass | Strongest visible feature | Readiness | Remaining limitation |
|---|---|---|---|---|---|
| Overview | 511 prospects, 6 researched, 4 shortlisted, 4 drafted, 1 approved; 5 recent rows; budget $4.16 left (6 of 10 runs) | shortlist +2, research +1 | metrics reconcile with every other page; full-width Top opportunities | Good | Top opportunities now reads "No verified capability evidence" plus indicative and context-only counts (D2); every disposition is "Research required" |
| Accounts / Discovery | `established_vbc` strategy, batch of 10 (8 new, 1 saved, 1 escalated) | none | editable strategy, "No AI cost", ranked list with rationale | Good | all candidates tie on fit 70 / coverage 50% (accurate, see D3) |
| Accounts / All prospects | 511 CMS records, filters, rank, researched flags | none | live filtering, evidence-aware rank, stars synced with shortlist | Good | none found |
| Shortlist | 4: Caravan, Advocate, Mercy, PBACO | Advocate, Caravan | researched/unresearched mix, fit and coverage side by side | Good | all four read "Research required" with the same next-action label |
| Research | 6 completed, 0 queue, 0 inconclusive; budget $4.16 | Mercy run | Completed tab with findings and dates | Good | no inconclusive or failed run exists; none was created |
| Outreach | 4 drafts: 1 approved, 1 stale, 2 not approved | none (see H) | Needs review / Approved / Stale tabs agree with the records | Good | Advocate draft v3 has the subject "Demo test" (existing record, left untouched) |
| Data sources | 3 active datasets (MSSP roster 511, PY2024 results 476, participants 15,329), 1 import | none | reporting periods, record counts, provenance and SHA-256 per snapshot | Adequate | one import history row |
| Agent activity | 6 runs, avg about 22 s, $0.82 spend, draft and approval timeline | Mercy run | real durations, costs and findings per run; approval badges resolve to current state | Strong | none |
| Org Overview | CMS context, qualification dimensions, gaps, sources | none | observed fit, coverage and bounds explained | Good | Mercy has no organization-specific evidence |
| Org Research | PBACO 9 findings (2 eligible, 1 scoring) with attribution, verification and eligibility columns | none | eligible vs not-eligible vs context, with reasons | Strong (PBACO) | Mercy 6 findings, 0 eligible |
| Org Opportunities | PBACO 8 rows across Indicative, Context only, Cited inference, Hypothesis | none | the four-level evidence-strength vocabulary on one page | Strong (PBACO) | "Matched capabilities" reads 0 workspace-wide (see D2) |
| Org Outreach | PBACO approved draft, 2 eligible facts, version history, brief | none | approval bound to a version; copy/download/print | Strong (PBACO) | Mercy: no draft (see H) |
| Org Activity | per-organization history | none | research, draft, approval events | Good | not individually reviewed beyond rendering |

## C. Workspace changes (all through normal application interactions)
| Change | Method | Rationale |
|---|---|---|
| Shortlist + Advocate Health Enterprise ACO (A1033) | UI toggle (`prepare.spec.ts`) | researched; 2 eligible verified facts; draft v3 shows version-bound approval going stale |
| Shortlist + Caravan Collaborative Pathways (A4604) | UI toggle | largest candidate (328,733 beneficiaries); 1 eligible fact; researched but undrafted, so a realistic "next action" |
| One research run, Mercy Health ACO (A2616) | UI "Run research" -> "Confirm and run", once | already shortlisted and never researched; ACO distinct from similarly named entities (e.g. A1215 Mercy Health Select) |
| Outreach generation for Mercy | **not performed** | the evidence safeguard does not permit a useful draft (see H) |
| Strategy, Discovery batches, review states, existing drafts, approvals | **unchanged** | not needed |

| Metric | Before | After |
|---|---|---|
| Spent | 749,776 micros ($0.75) | 843,958 micros ($0.84) |
| Reserved | $0.00 | $0.00 (released on settle) |
| Remaining | $4.250224 | $4.156042 |
| Research runs started | 5 of 10 | 6 of 10 |
| Researched / shortlisted | 5 / 2 | 6 / 4 |
| Drafts / approved | 4 / 1 | 4 / 1 |

Total new spend: **$0.094182**, one run, zero retries. Re-running the paid spec is refused by the ledger
and by the app; spend was unchanged by that rerun.

## D. Recommended hero account
| Account | Research | Draft / approval | Verdict |
|---|---|---|---|
| **PBACO Holding (A1001)** | 9 findings, 2 eligible (1 scoring), 7 of 9 excerpts verified | v1, approved, version history, brief | **Recommended.** Strongest on every tab: evidence table with all attribution outcomes, 8 opportunity rows in all four strength levels, approved draft |
| Advocate (A1033) | 7 findings, 2 eligible | v3 human edit, stale | best for the approval-goes-stale clip; but v3's subject is "Demo test" |
| Caravan (A4604) | 5 findings, 1 eligible | none | good "next action" example |
| Mass General Brigham, Baylor | 10 / 7 findings, 0 eligible | v1 each, not approved | honest "no eligible evidence" examples |
| Mercy (A2616), fresh | 6 findings, 0 eligible | none | best for showing the safeguards working, weakest as a sales story |

### D1. Mercy before and after research
| | Before | After |
|---|---|---|
| Observed fit | 70 | 70 |
| Evidence coverage | 50% | 50% |
| Disposition | Research required | Research required |
| Bounds | 35 to 85 | 35 to 85 |
| Dimensions (tier) | Need unknown, Financial 50, VBC 75, Readiness unknown, Scale 100, Timing unknown | identical |
| Eligible findings | n/a | 0 of 6 (5 facts, 1 low-confidence inference) |
Qualification did not move because no finding became eligible evidence. That is the designed outcome,
not a defect, and it is preserved here as an unfavourable result.

### D2. Why Top opportunities read "hypothesis only" (corrected in the release pass)
`workspaceViews.overview` counts researched accounts per capability and how many are `supported`, which
requires an **eligible research fact whose text matches that capability's keywords**
(`domain/opportunities/match.ts`). No eligible fact in the workspace matches a capability, so `supported`
is 0 everywhere; the cards that do exist are Indicative (CMS-triggered) or Context only, never bare
hypotheses. The label was therefore wrong. It now reads, for example, "4 of 6 researched accounts - No
verified capability evidence - 4 indicative (CMS data)". The rollup gained `indicative` and `contextOnly`
counts; matching, scoring and evidence rules were not changed.

### D3. Are the uniform Discovery scores accurate?
Yes. Policy tiers are coarse buckets: any positive PY2024 earned savings is tier 50; two-sided risk lifts
VBC to 75; 50,000+ beneficiaries is scale tier 100 (`domain/qualification/policy.ts`). Every candidate in
this strategy lands in the same buckets, so fit is 70 and coverage 50% for all. Ranking then breaks ties
by lower bound, coverage, scale, savings, ACO ID (`domain/discovery/select.ts`), which is why the list is
ordered by beneficiaries (328,733, 154,409, 110,957, ...). Scores were not diversified.

## E. Actual research outcomes (all 6 runs)
| Org | Findings (eligible) | Cost | Duration | Searches / fetches | Fit / coverage |
|---|---|---|---|---|---|
| A1001 PBACO | 9 (2) | $0.194 | 28 s | 2 / 1 | 67 / 60% |
| A1033 Advocate | 7 (2) | $0.105 | 27 s | 2 / 0 | 65 / 65% |
| A4604 Caravan | 5 (1) | $0.181 | 16 s | 3 / 0 | 70 / 50% |
| A4641 MGB | 10 (0) | $0.103 | 23 s | 2 / 0 | 70 / 50% |
| A2542 Baylor | 7 (0) | $0.137 | 18 s | 2 / 1 | 70 / 50% |
| **A2616 Mercy (new)** | **6 (0)** | **$0.094** | **17.7 s** | **2 / 0** | **70 / 50%** |
Mercy run detail: model `claude-sonnet-5-5`, 24,701 input and 2,478 output tokens, status Completed,
reservation of up to $0.97 released on settle, no error. All six Mercy findings were `page_not_retrieved`
(the run made no page fetch, and a search result alone does not verify a claim) and attribution
`unresolved` ("does not name the ACO, a participant, or a related organization"): the product text names
"Mercy", the parent system, not "Mercy Health ACO, LLC". That is the parent-versus-ACO distinction working.
A pattern worth knowing: 4 of 6 runs made 0 page fetches, which is why coverage rarely rises. The
evidence rule was not relaxed.

## F. Strongest evidence examples
| Example | Finding | Source | Decision | Scoring impact |
|---|---|---|---|---|
| Verified and scoring (PBACO f8) | PY2025 analysis lists PBACO 9th by earnings: 141,228 beneficiaries, 4.8% savings rate, $72.4M earned, down from $107.9M in PY2024 | scoperesearch.co/insights/mssp-results-2025 | Direct target, verified, eligible, **Scoring fact** (timing) | PBACO coverage is 60% with 1 scoring fact (not attributed to this fact alone) |
| Verified, context only (PBACO f6) | 15,000 clinicians in 30 states, 825,000+ patients; manages ACO Health Partners' MSSP ACO | waysandmeans.house.gov testimony PDF, 2026-04 | Direct target, verified, **Eligible, context** | none (context dimension) |
| Rejected: unresolved attribution (PBACO f2 to f5) | quality results, claims surveillance, KLAS ranking | same PDF, pbaco.org | verified excerpt but does not name the ACO/participant | not scored |
| Rejected: not verified (PBACO f1, f9) | Zynix AI partnership press release | businesswire.com | `page_not_retrieved` | not scored; still shown, flagged |
| Verified participant evidence (Advocate f2) | PY2026 participant list includes legacy Advocate, Aurora, Atrium Health, Wake Forest entities | advocatehealth.com ACO participant list PDF | eligible, high confidence | Advocate coverage is 65% with 2 eligible facts |
| Excerpt check failure (Advocate) | one finding `excerpt_not_found` | n/a | rejected | not scored |

## G. Strongest opportunity examples (and the weak ones to avoid)
1. **Advocate: cross-system quality and care-gap workflow support for independent practices**
   (Cited inference). Established: participant list spanning legacy Advocate, Aurora, Atrium Health and
   Wake Forest entities plus many independent practices across GA, IL, NC, WI (eligible Advocate f2;
   source URL in section F). Capability: Quality measure gap closure. Value: less manual care-gap
   coordination across heterogeneous practices. Unknown: who owns this work, current tooling, budget.
   Question: "How are quality measure data and care-gap lists currently delivered to independent practices
   versus system-employed practices across GA, IL, NC and WI, and who owns that work?"
2. **PBACO: Referral management** (Indicative, CMS-derived; support from verified f6 network scale).
   Capability: Referral management. Value: referral follow-up grows with network size. Unknown: whether
   referrals are a problem at all. Question: "How are referrals tracked to completion across participants,
   and where do they stall?"
3. **PBACO: Claims-integrity and data-timeliness tooling for two-sided risk** (Cited inference). Source:
   House Ways and Means testimony (excerpts verified, but attribution unresolved so not scored). Value:
   earlier visibility into claims data under risk. Question: "How much of the DME-fraud investigation and
   attestation workflow is manual today, and where would more timely data or workflow tooling have the most
   impact?" **Use with the caveat that its supporting findings are not eligible evidence.**
Avoid presenting as established: PBACO "Complement AWV and post-discharge automation" (rests on the
unretrieved Zynix press release) and every "Hypothesis" row.
**Most compelling Opportunities page to record: PBACO**, because it shows all four evidence levels
(Indicative, Context only, Cited inference, Hypothesis) with a question per row.

## H. Outreach and discovery brief
**Recommended draft and brief: PBACO (A1001).** Draft v1 (model, 2026-12-11), subject "A question about
referral coordination across PBACO's network", states its own limits ("That is only a hypothesis; I have
no organization-specific evidence that it is a need"), 2 eligible facts cited, **Approved** (Dec 11, 2026
04:10 UTC) bound to that version and evidence, brief approved.
**Brief export verified live** (`e2e-live/brief.spec.ts`, passed): Copy brief and Download .md produce
identical text (clipboard CRLF normalised), the text contains the disclaimer and cited facts that are
also in the rendered brief, and Print or save as PDF invokes the print dialog (stubbed; no PDF rendered).
**Mercy: no draft was generated.** The Outreach tab says "None of the 5 facts in the latest run
qualifies as eligible evidence". At acceptance time it still offered "Generate draft (paid, about $0.01)"
(a defect). **Corrected in the release pass:** the server now exposes `canGenerate` from the same rule the
model input uses, `requestDraft` refuses before reserving anything ("Verified supporting evidence is
required before generating outreach."), and the button is disabled with that explanation. The Mercy brief
is available and honest (CMS snapshot, unknowns listed, not approved).
**Not validated live on a new draft:** edit, new version, stale approval and re-approval. Evidence that
the mechanism works: Advocate's existing history (v1 -> v2 -> v3 edits, approval granted, now **stale**,
visible in Agent activity and Outreach), and the Vitest suite. Doing it live needs a fresh account with
eligible evidence (see Section K).

## I. Engineering differentiators (UI interaction -> implementation)
| Differentiator | Interaction to show | Where |
|---|---|---|
| Structured healthcare data ingestion | Data sources: three datasets, periods, counts, SHA-256 | `convex/ingestion*.ts`, `convex/snapshots.ts`, `domain/dataset` |
| Deterministic acquisition strategy | Discovery: Edit strategy, "No AI cost", ranked batch with rationale, duplicate-batch guard | `domain/discovery/*`, `convex/discovery.ts` |
| Transparent qualification | Org Overview: dimensions, bounds, coverage vs fit | `domain/qualification/policy.ts` (policy mvp-2026-12-v2) |
| Independent evidence checks | Org Research: attribution, verification, eligibility columns | `domain/research/*`, `convex/research.ts` |
| Bounded AI research | Run research: confirm text, one search/fetch budget, no retry | `convex/researchActions.ts`, `researchWorkflow.ts` |
| Budget enforcement | Confirm text "reserves up to $0.97", budget card, run allowance, refusal | `convex/research.ts` (`canReserve`), `domain` budget policy |
| Persistent workspace state | shortlist, review states, drafts survive reload | `convex/schema.ts`, `workspaceViews.ts` |
| Version-bound human approval | Approve, edit -> stale, re-approve | `convex/outreach.ts` (`approve`, `approvalStateFor`) |
| Operational observability | Agent activity: durations, costs, findings, approval timeline | `app/_components/ActivityLive.tsx`, `workspaceViews.activity` |

## J. Video storyboard (cinematic sequence, 9 clips)
All at 1920x1080, signed in, intro already seen unless noted. Cuts are suggestions; the narration is yours.
1. **Landing to sign-in** `/` -> `/sign-in`. Signed out. Record the entrance animation, "Explore Growth
   Studio" click. Emphasize: "Growth begins with knowing." Value: first impression. Tech: public page
   exposes no workspace data (verified). Cut: 8 s. Graphic: title card.
2. **Intro to Overview** `/overview`, fresh tab session. Record the 2.4 s brand intro resolving into the
   dashboard. Emphasize: 511 prospects, 6 researched, 4 shortlisted, budget $4.16. Tech: counts reconcile
   across pages. Cut: 10 s. Graphic: counter-up of the five metrics.
3. **Strategy-driven discovery** `/discovery`. Open Edit strategy, show criteria, "No AI cost", the
   ranked list and a rationale. Emphasize: CMS-only selection, unknowns listed. Tech: deterministic
   ranking. Cut: 20 s. Graphic: arrows from criteria to the ranked rows.
4. **Directory filtering** `/prospects`. Filter by state/track, sort evidence-aware rank. Tech: 511 CMS
   records. Cut: 10 s.
5. **Shortlist** `/shortlist`. Four accounts, fit and coverage, mix of researched states. Cut: 8 s.
6. **Bounded research (pre-recorded outcome)** Mercy A2616 `?tab=research`. Show "Run research", confirm
   panel ("reserves up to $0.97"), then the completed result and Agent activity row ($0.094, 17.7 s).
   Do not re-run live. Tech: budget enforcement, one-run guard, honest 0-eligible result. Cut: 25 s.
   Graphic: reservation -> settle animation.
7. **Evidence inspection (hero)** PBACO `?tab=research`. Filter all findings; point at "Direct target"
   vs "Unresolved", "Verified" vs "Not retrieved", "Scoring fact" vs "Eligible, context". Emphasize:
   qualification impact (fit 67, coverage 60%). Tech: independent evidence checks. Cut: 30 s.
8. **Opportunities** PBACO `?tab=opportunities`. Walk Indicative -> Context only -> Cited inference ->
   Hypothesis and one discovery question. Tech: registry mapping and strength labels. Cut: 25 s.
9. **Outreach, approval and brief** PBACO `?tab=outreach`. Show approved draft, 2 eligible facts, version
   history, then Copy brief / Download. Cut to Advocate Outreach to show a **Stale** approval (use only
   the Stale badge; its subject is "Demo test"). Tech: version-bound approval. Cut: 30 s. Graphic: lock
   icon binding draft + evidence hashes.
Optional close: Agent activity timeline (operational observability), 10 s.

## K. Honest limitations
- **Implemented and verified live:** landing and route protection, intro, all eight pages, six
  organizations' tabs, shortlist toggles, one paid research run with confirm/reservation/settlement,
  duplicate-run guard (ledger and app), brief copy/download/print for PBACO.
- **Not exercised in the final acceptance pass:** live outreach generation and re-approval. New-draft generation, edit, stale and re-approval (blocked for Mercy by the
  evidence rule; mechanism evidenced by Advocate's history and unit tests). A new draft needs a fresh
  account with eligible evidence. **A second paid run would materially improve the demo only for that
  reason**; it would be a gamble (4 of 6 runs verified no pages) and is not requested here.
- **Defects found at acceptance:** (1) the Overview "hypothesis only" label and (2) the paid "Generate
  draft" button offered with no eligible evidence; **both corrected in the release pass** (regression tests
  in `convex/outreach.test.ts`, `tests/opportunity-label.test.ts`, `e2e/block-n.spec.ts`, and live read-only
  checks in `e2e-live/release.spec.ts`). (3) Advocate draft v3 has the placeholder subject "Demo test";
  an existing record, left untouched.
- **Not tested:** production build (live checks ran on the local `next dev` server), mobile layouts in
  the live app, Clerk sign-out/expiry, PDF output, multi-user roles.
- **Interpretation limits:** evidence coverage is how much of the policy is known, not statistical
  confidence. Earned shared savings is historical capacity, not a software budget. Opportunity labels
  are hypotheses for discovery, not confirmed needs. This is an independent prototype, not affiliated
  with Beacon Health.
- **Claims not made:** production readiness, validated ROI, customer adoption, or any Beacon endorsement.
  The research page-retrieval limit (4 of 6 runs fetched no page) bounds how much evidence is scored;
  evidence and approval evaluation are bounded by design (research, outreach and approval checks cover
  the most recent organizations, and the Overview notes when coverage is truncated).
- **Offline gate and landing tests:** the three landing and sign-in tests added with the landing page could
  not pass under the gate's placeholder Clerk keys (Clerk's development handshake redirects to the
  placeholder domain; the sign-in card is rendered by Clerk). The landing tests now carry a signed-out
  placeholder development-browser cookie; the Clerk-card test skips under placeholder keys and is covered
  against the real instance by `e2e-live/landing.spec.ts`. No authentication behavior was changed.
