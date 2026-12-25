# Block G: product design overhaul, refinement and validation record

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Scope was set by the Block G brief and its supplemental visual direction. Block G made no change to scoring weights, the `mvp-2026-12-v2` policy, evidence validation, budget caps, authorization or approval rules.

## Requirement status
| Item | Status | Evidence |
|---|---|---|
| G1 functional baseline, sort/pagination regression, console | Complete | e2e directory, sort and pagination tests; console-cleanliness test over three researched profiles x three tabs; screenshot run logged 0 console messages on all 21 captures (`docs/screenshots/g/console.json`). Grammarly hydration attributes are not suppressed in app code; verify once in an extension-free browser (manual). |
| G2 design system | Complete | `docs/DESIGN_SYSTEM.md` Block G section; tokens and shared primitives |
| G3 shell | Complete | grouped Workspace and Operations navigation, responsive top bar |
| G4 overview, prospects, organization, shortlist | Complete | screenshots 01 to 04, 09 |
| G5 research workspace and evidence inspector | Complete in code, thin in the preview | live app shows the budget card; the read-only preview has no budget data and says so rather than faking one (screenshot 05) |
| G6 opportunities, outreach inbox and editor, outdated drafts, brief | Complete | server-side refusal of approval for a draft whose evidence basis is not current is enforced in `convex/outreach.ts` `approve` and covered by `convex/outreach.test.ts` |
| G7 agent activity | Complete | expandable run details, "Not recorded" never shown as zero |
| G8 data sources | Complete | dataset cards, history table, provenance disclosures |
| G9 demo recommendation | Below | no paid calls made |
| G10 payer expansion | Not started, by instruction | see Block F F5 |

## Test reliability finding
During validation an initial full `vitest run` reported "4 failed | 219 passed (2 files failed)". The command that produced it piped output through `tail`, so the failing test names were **not preserved and cannot be recovered** (the only artefacts are the summary lines; checked for logs in the earlier session's task outputs and found none relating to it). The investigation therefore reproduces the failure class rather than the exact four failures:
1. Two later full runs, with complete verbose logs and the real exit code (`test-logs/`, git-ignored), passed 223 of 223.
2. Measured idle runtimes: every domain test is under 1s except the gitleaks spawn at about 4s, against vitest's default 5s test and 10s hook limits; the Convex project already allowed 120s.
3. Re-running the domain project while all cores were saturated (40 busy processes on 20 logical CPUs) reproduced timeouts: `roster-fixture` (511-record parse) and `qualification` hit "Test timed out in 5000ms", `research-regression` hit "Hook timed out in 10000ms", and the gitleaks test exceeded its explicit 60s. The first failing run took 365s against about 220s for clean runs, consistent with a loaded machine.
4. Change: the domain project now sets `testTimeout` and `hookTimeout` to 30s with the measurements in a comment. No assertion was edited or skipped. Re-running the domain project under the same load afterwards passed 139 of 139.
Residual: this shows the failure class is load-induced timeouts and removes it; it does not prove the original four were that class. If a failure recurs, the saved logs (`bunx vitest run --reporter=verbose > log 2>&1; echo exit=$? >> log`) will identify it.

## E2E and accessibility findings fixed in this pass
The e2e suite initially failed 7 of 33. Causes and fixes (assertions were not weakened; where a test was wrong it was made precise):
- Real defects fixed in the app: tablists whose children were not tabs (axe `aria-required-children`/`parent`); evidence rows whose accessible name did not contain their visible text (`label-content-name-mismatch`); a link nested inside a `summary` on Agent activity (`nested-interactive`; the link moved into the expanded details); a duplicated "Qualification by dimension" heading; the same privacy paragraph rendered twice on the organization page; directory selects without an exact accessible name; and a horizontal-overflow regression on narrow screens (the redesigned `tbl-wrap` lacked `position: relative`, so visually-hidden cells widened the page).
- Tests made precise: the "Hypothesis" and "Not eligible" locators matched hidden `<option>` elements; the privacy-note locator matched a duplicate; the overview test forbade the word "conversion" and "forecast" while the page deliberately says "progress, not conversion" and "Nothing here is a forecast". It now removes exactly those two disclaimer phrases and the research-budget panel (which legitimately shows actual spend) before checking that no pipeline value, forecast, win rate or dollar figure appears elsewhere.

## Visual review: before and after (preview, 1440x900 and 390x844)
Compared against the four references. Improved in the corrective pass: the three-line fixture banner became a one-line strip (it pushed every page down and consumed a quarter of the mobile screen); the Prospects sort select no longer clips and the toolbar sits on one row; the Disposition badge no longer overflows the qualification summary and "43-78" no longer wraps; raw CMS field chips and repeated per-metric caveats moved behind one "Basis and source fields" disclosure per dimension; expanded run details use two columns; data-source cards no longer touch the next heading; badges use the app font. Before shots: `docs/screenshots/g-before/`; after: `docs/screenshots/g/`.
Remaining gaps against the references (not built, by instruction or because data does not exist): map, bulk research, per-row "Researched" status pills in the directory and a research-ready queue with selection (bulk research is out of scope). The Research workspace is sparse in the preview because the preview has no budget or queue data.

## Demo recommendation (G9). No paid operation was run
Based on the three recorded runs (fixture preview; the live signed-in workspace may differ in draft basis, so confirm there):
- **Primary: A1033 Advocate Health Enterprise ACO.** Highest evidence coverage (65%), the only account with scored evidence (2 of 6 findings eligible), direct-target findings (PY2026 participant list, PY2024 disclosure) and two capability matches. Honest weaknesses to say aloud: Need and Timing are Unknown, and capability matches are discovery hypotheses.
- **Backup: A4641 Mass General Brigham ACO.** Most findings (10) and the strongest need narrative, but 0 of 8 findings are eligible and coverage is 50%, so it demonstrates the "context only" evidence classification rather than a score gain. A2542 Baylor Scott & White (0 of 6 eligible, 50%) is third.
- **Would targeted research help?** Yes, for Need and Timing on A1033 (the two Unknown dimensions): ask for organization-specific quality-reporting or care-gap workflow evidence, leadership or initiative changes in the last 12 months, and PY2025 results. Run cap is 3 of 3, so this needs explicit authorization to raise.
- **Drafts:** all three drafts are v1 model drafts written before the strengthened policy; whether each is outdated is decided server-side by evidence fingerprint and the Approve action refuses outdated ones. Regenerate the one you will demo after any new research.
- **Expected cost from recorded runs:** research about $0.10 to $0.14 per account (recorded settled costs $0.105, $0.137, $0.103); a draft about $0.007 to $0.008; so one more A1033 run plus a fresh draft is about $0.15 against $4.65 remaining of $5.00.

## G10 payer expansion
Not started. Block F recorded it as deferred: it needs inspection of CMS contract and enrollment schemas and a separate payer policy. No payer claims exist anywhere in the app. Recommendation: do not attempt it before the interview.

## Deviations and limitations
- The reference files are named differently from the brief (`01-overview.png` etc. do not exist); the four files present were used in the brief's order.
- Verification here used the fixture preview. Signed-in behaviour (Clerk, live Convex data, shortlist and approvals persistence, Grammarly-free console) remains a manual check in your session.
- The original Block G brief was not in the repository; it was recovered from the earlier session transcript, so requirement status above is against that text.

## Authenticated regression: Overview "This page could not be loaded" (found in manual acceptance)
**Root cause.** The Convex query `workspaceViews:overview` was killed by Convex's 1 second query limit ("Function execution timed out (maximum duration: 1s)" in the deployment logs; reproduced read-only with `convex run workspaceViews:overview --identity <admin>` against the real local data). `loadOrgContext` re-reads the entire workspace enrichment (up to 5,001 records in each of the three scoring datasets, including participant names) on every call. Block G (commit `c2f3be6`) added a second loop that scores every researched organization for the new opportunities rollup and recent table, on top of the existing loop over drafted organizations, with nothing shared. In the real workspace the same three organizations are researched and drafted, so the full read ran six times instead of three. The query threw, and `app/(app)/error.tsx` rendered its generic message, which hides the cause. It is not a serialization, schema, identity, authorization or deployment problem: the fixture preview and the existing tests use fixture-sized data that never nears the limit, and `overview` had no Convex test.
**Affected routes (checked read-only against the real data).** Overview failed. Directory (`organizations:list`), organization detail, research, outreach, `workspaceViews:activity` and `research:budgetStatus` succeeded. Shortlist has the same per-organization full read (`shortlistList`); it passed only because the shortlist was empty, and would have failed as it grew, so it is fixed too.
**Fix.** `loadOrgContext` takes an optional pre-loaded enrichment. `overview` loads enrichment once and scores each organization once (a per-query memo); `shortlistList` loads it once. No data, schema, authorization or scoring change.
**Regression test.** `convex/workspaceViews.test.ts` seeds three organizations that are each researched, drafted and shortlisted (the shape of the real workspace), counts full enrichment reads, and asserts one read per query plus unchanged results and unchanged refusal of non-members. On the previous code it fails with 6 reads for Overview and 3 for Shortlist; with the fix both are 1. Timing is not asserted because convex-test has no query time limit and fixtures are small; the read count is the invariant that prevents the timeout.
**Limitation.** Per-query cost still scales with the size of the enrichment data (one full read per query). A single read is well under the limit for 511 organizations, but a materialized per-organization summary would be the next step if the roster grows substantially. The Playwright preview cannot catch this class of defect, because it computes from fixtures in Node, not through Convex.

## Block G.1: corrective polish pass

Scope: targeted refinements only, no new design direction, no backend change.

### Timeout errors
The four reported Convex request IDs belong to `workspaceViews:overview` runs that exceeded the 1 second query limit at 4:08 to 4:14 PM on 2026-12-10, before commit 8484d59 (enrichment loaded once per query). `convex logs --history 300` shows no timeout after 4:14:03 PM, and five fresh authenticated `convex run workspaceViews:overview` calls succeeded. Conclusion: historical, not reproducible, so no backend optimization was made. Residual: one query still reads the full enrichment once; it scales with roster size.

### UI refinements
- Tabs: removed the stray vertical scrollbar (cause: `.tabs ul` `overflow-x:auto` with a 1px spill); narrow screens scroll horizontally only.
- Buttons share one height, icon size and gap; tighter vertical rhythm; table cells vertically centred; clickable table rows and execution rows have hover, focus and chevron affordances.
- Overview: removed the duplicated KPI strip, aligned acquisition counts and progress, folded eligible-fact counts into the evidence-coverage cell (no horizontal scroll).
- Prospects: intro copy corrected (public CMS data plus eligible public web research for researched organizations); one-line ranking hint with "How ranking works" opening the existing methodology disclosure.
- Organization: observed fit shown once (ring caption); concise disposition; unknown reasons on demand ("Why unknown").
- Research: structured summary with original text on demand; Eligibility, Attribution and Verification filters visible, others under "More filters"; evidence rows distinguish "Sets <dimension>" from "Eligible, context"; the inspector gains a "Sets a qualification dimension" step.
- Opportunities: discovery questions prominent in each card; concise strength badges, full label inside details.
- Outreach: outdated evidence and stale approval merged into one structured notice; blocked approve control is visibly disabled with an explanation (server enforcement unchanged; no drafts regenerated, all versions preserved).
- Brief report: toolbar above a dedicated scroll area holding a Letter-proportioned page; print, copy and Markdown download preserved.
- Empty states share one pattern (icon, heading, description, action); Shortlist uses it with "Explore prospects". Data sources "Handling" detail is behind a disclosure.

## Block G.2: typography and copy polish
Frontend only. Page titles are 35px (28px under 860px) in warm ivory with consistent weight and tracking and wrap safely beside actions; section headings are 21px (19px on small screens). `PageHeader` gains an amber `eyebrow` (Growth intelligence, Account intelligence, Account prioritization, Research workspace, Customer engagement, Data infrastructure, Agent observability) . Introductory copy is now one concise business sentence per page; the "About this page" disclosure was removed at the owner's request; methodology remains in "How ranking works" and the section notes. The Prospects results line keeps "CMS 2026 roster, PY2024 results" visible. Eligible-fact counts are a faint secondary line under the coverage percentage. The e2e PY2024 locator now targets that visible line. No backend, policy, data-model or persisted-record changes.

Prospects toolbar: compacted to one row (State and Track labels visually hidden but still accessible names; Sort keeps an inline label).
