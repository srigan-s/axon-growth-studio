# Setup and verification

How to run, demonstrate and verify Growth Studio. Everything marked **YOU** is a manual step for the project owner. Never paste secret values into chat, issues or commits; they live only in `.env.local` (git-ignored) and in the Convex deployment's environment variables.

**Verification status:** the credential-free synthetic demo below was run from an isolated local clone of the release branch with no `.env.local`, Convex data, Clerk keys or provider keys (2026-12-20, Windows 11). The clone shared a warm package cache with the development machine, so it was **not** tested on a completely fresh machine, and the signed-in setup, the production build and the test suites were not re-run from that clone. The remaining instructions were checked against the repository's scripts and configuration and used on the development machine (Windows 11, Edge as the Playwright browser).

## Prerequisites
- Node 22.12 or newer and Bun 1.4.5 (`package.json` `engines` and `packageManager`; `tools.lock.json`).
- **gitleaks 8.30.1** for the secret scan and one domain test. Download the release archive named in `tools.lock.json`, verify its SHA-256 against that file, and either place the binary at `~/.tools/gitleaks/8.30.1/gitleaks` (`.exe` on Windows) or point `GITLEAKS_BIN` at it. `scripts/secrets.ts` refuses any other version. CI installs it the same way (`.github/workflows/ci.yml`).
- Playwright uses the installed Edge on Windows (`PW_CHANNEL=msedge`, set automatically by `bun run gate`) and Playwright's Chromium in CI. The Chromium download path has not been tested locally.

## Operating modes and what each needs
| Mode | Credentials | Command | Notes |
|---|---|---|---|
| **Fixture preview** | None for the preview itself | `GS_DEV_PREVIEW=1 bun run dev` | Fictional people, recorded research, real CMS data, read-only. Browser tests run it with placeholder Clerk values (see `scripts/gate.ts`); running with no `.env.local` at all is unverified. Development only; 404 in production builds |
| **Signed-in local workspace** | Clerk development app keys in `.env.local`; `CLERK_JWT_ISSUER_DOMAIN` and `BOOTSTRAP_ADMIN_EMAIL` on the Convex deployment | `bunx convex dev` and `bun run dev` | Local anonymous Convex backend on 127.0.0.1:3210. Sections 1 to 4 below |
| **Live Claude research** | `ANTHROPIC_API_KEY` on the deployment | in the app, Run research | Paid, explicit, one run at a time. Hard limits: $5.00 total, 10 runs, 5 searches and 5 fetches per run |
| **Live Sixtyfour discovery** | `SIXTYFOUR_API_KEY` on the deployment **and** a provider budget above zero | operator mutation, then Find decision-makers | **Primary workspace: not configured** (the key was removed after the D52 test run). One controlled single-account request passed in an isolated local environment and one in this workspace under D52 (see "Live integration validation" below). Wider use also needs provider usage terms resolved; see [LIVE_VALIDATION_SETUP.md](LIVE_VALIDATION_SETUP.md) and [DATA_LIFECYCLE.md](DATA_LIFECYCLE.md) |
| **Convex cloud** | A Convex team in good standing | n/a | **Blocked:** the team is disabled on Convex's side. Nothing is deployed |

Locally `SIXTYFOUR_API_KEY` is unset and the Valley network source is `not_configured`. The provider budget limit is 0 (set after the D52 run; the recorded spending is kept), so live discovery is off even if a key were set.

## Reproducible synthetic demo (no accounts)
1. Install and start (use `bun run dev -- --port 3150` if port 3000 is busy):
   - Bash: `bun install --frozen-lockfile && GS_DEV_PREVIEW=1 bun run dev`
   - PowerShell: `bun install --frozen-lockfile; $env:GS_DEV_PREVIEW = "1"; bun run dev`
2. Open `http://localhost:3000/dev-preview/demo` (this is the populated demonstration; no other route is needed for it): the fictional "Example Synthetic ACO" with synthetic decision-makers, two Beacon members, two intermediaries and ranked introduction paths. Every person and source is invented.
3. The demo shows two verified decision-makers with evidence, two uncounted candidates, and introduction paths of each class (2 direct, 1 through one person, 1 potential). The clean-clone run rendered the paths without console errors, but at that time one path target was listed as a candidate; that fixture inconsistency was then corrected, and `tests/synthetic-demo-consistency.test.ts` now compares the listed status with the generated paths. Other routes: `/dev-preview/prospects/A1033` (real CMS account detail, research, qualification, strategy and notes in memory), `/dev-preview/overview`, `/dev-preview/discovery`, `/dev-preview/shortlist`, `/dev-preview/outreach`.
4. Nothing is saved. Real organizations in the preview never show synthetic people, and the preview shows no real people.

## Canonical verification commands
| Command | What it runs |
|---|---|
| `bun install --frozen-lockfile` | Install; fails if the lockfile would change |
| `bun run lint` | Biome. Baseline: **171 warnings, 0 errors** (existing, not new) |
| `bun run typecheck` | Strict TypeScript |
| `bun run test` | Vitest, both projects (domain and convex). Use this, not `bun test` |
| `bunx vitest run --project domain` | Domain tests only (seconds) |
| `bunx vitest run --project convex <file>` | One backend test file |
| `bun run secrets` | gitleaks plus the contact-data policy scan over tracked files (stage new files first) |
| `bun run build` | Production build (needs placeholder Clerk and Convex values, set by the gate) |
| `bun run e2e` | Playwright, dev server on 3137 and production server on 3138 |
| `bun run gate` | All of the above in order, offline, with placeholder credentials |

Stop any process on ports 3137 and 3138, and a dev server if you see lock or port conflicts, before the gate.

## Final gate recorded for V2 (2026-12-20, commit `d17c4c8`)
| Check | Result |
|---|---|
| Unit and backend tests | 656 passed across 57 files (404 domain, 252 backend), about 327 s |
| Browser tests | 87 passed, 1 skipped, 0 flaky, about 3 minutes |
| Production build, typecheck, secret scan | passed |
| Lint | 171 existing warnings, no errors |

The one skip is the sign-in card test, which is skipped by design when the Clerk key is a placeholder; `e2e-live/landing.spec.ts` covers it with a real instance.

**Reliability risk:** the backend project once timed out in ingestion-related hooks under parallel load (D31, 5 of 123 tests at the time). The fix was configuration (`hookTimeout`, `maxWorkers: 4`, `sequence.groupOrder`), not a change to any assertion. Recent full runs were clean, but the instability is a known, observed risk on slower or busier machines.

## Automated coverage versus outstanding checks
| Kind | Covers |
|---|---|
| **Automated** (above) | Domain rules, backend authorization and workflows against convex-test, fixture preview in a browser, accessibility checks, secret and contact-data scan |
| **Authenticated, by hand** (owner, local Clerk and Convex) | Strategy editor, hiring and freshness behavior in the signed-in UI, account notes with each role, outreach approval states after the policy-key change, dashboard on real data. Earlier milestones (people, manual network, deletion) have been exercised signed in |
| **External, unverified** | Broader Sixtyfour usage terms and quality at scale (one single-account live request is recorded below), Valley, a Convex cloud deployment, hosted Next.js, a real careers-page hiring finding |


### Live integration validation (2026-12-21)
A controlled, single-account live integration test of Sixtyfour Company Intelligence (micro tier, one organization, one request, no retries) was completed successfully. It ran in an isolated local environment: a temporary workspace on a separate local Convex backend and checkout, using only the publicly available CMS roster and the owner's own existing free provider credits. The temporary environment and its data were deleted afterwards. The primary workspace was not touched and is still unconfigured for live discovery (no provider key, no provider budget).

| Stage | Result |
|---|---|
| Workspace authorization, credit reservation, single outbound request | Verified |
| Provider response handling and identity normalization | Verified |
| Affiliation and evidence attribution, first-party verification, eligibility classification (candidates stay out of verified counts) | Verified; the stored rows were also re-classified independently with the production classifier and agreed with the UI |
| Persistence, audit records, reservation release, settlement agreeing with the provider's own accounting | Verified |
| Authenticated UI (results display, disabled Refresh after a fresh result) | Verified |
| Introduction paths | None were generated, as expected without network data |
| Dashboard counts | **Only partly checked**: counts were confirmed at the data level and on the account page, but the dashboard itself was not observed |

**Not validated:** broader provider usage permissions (retention, LinkedIn-derived data and any use beyond this internal test remain open under D40 and D41), quality or coverage at scale, batches, refusals and retries against the live provider, and Valley (not configured). This test does not validate Valley or any relationship data. Provider-derived data from the test is not part of the repository, the documentation or the demo.

### Primary-workspace run (D52, 2026-12-21)
One discovery run against A1033 was made through the signed-in application with a 0.5-credit limit, as approved in D52. **Completed backend acceptance checks** (below) were run read-only afterwards, against the stored rows, the production eligibility function (`eligibilityOf`, shared by the People tab and the network paths) and a full backup taken before the run. The key was removed once they passed, and the budget limit was then set to 0 with the spending history kept. **Pending authenticated UI checks** are listed after the table.

| Check | Result |
|---|---|
| Run | One run, status completed, 3 leads accepted and 0 rejected |
| Credits | Reserved 0.5 and settled at or below the reservation; the budget ledger's spent amount equals the run's settled credits; nothing remains reserved |
| Persistence | 3 people, 3 affiliations and 5 evidence claims, all tied to the run and to A1033 only |
| Eligibility (production classifier) | 1 verified leader (machine-verified first-party claims), 2 candidates (provider-only or unchecked evidence, never counted), 0 stakeholders; matches the counts the UI showed |
| Dashboard and account counts | Equal at data level, using the same production derivation for both; the screens themselves are confirmed by the owner's smoke test |
| Prohibited data | No email address or phone number in any provider-derived row; no raw payload strings; only allow-listed fields stored; the longest stored string was 143 characters; profile URLs are text only |
| Other records | All 23 application tables compared (organizations, research runs and summaries, shortlist, outreach drafts and approvals, qualification strategies, account states and reviews, source records, suppressions and the rest) are identical to the pre-run backup; audit history only gained the two run events (started and completed). The workflow engine's own internal tables were not compared; they necessarily record the run |

This is a second single-account request. It does not validate batches, refusals or retries against the live provider, broader usage permissions, quality at scale or Valley. The provider-derived records are private and temporary: clean up by 2026-12-28 as described in [DATA_LIFECYCLE.md](DATA_LIFECYCLE.md), "Temporary local provider test (D52)". Until then A1033's People & Introductions tab shows the run's results, and the empty-state expectation in smoke test E does not apply.

**Pending authenticated UI checks (owner, signed in; none was run by the assistant):** on the A1033 account page opened from the directory, the People & Introductions counts row shows 1 verified leader and 2 candidates (candidates are not counted and not labelled verified); the same counts appear in the account overview, on `/overview` and on the dashboard; discovery is unavailable ("Live discovery is not enabled"); then the remaining items of the smoke-test checklist (outreach approvals show as stale after the signals-v4 change, the A1001 numbers are unchanged, notes, strategy editor).

To repeat the method: create a separate checkout and local backend (no second workspace can exist on one deployment), create a workspace with `bootstrap:createWorkspaceWithAdmin`, import the roster with `ingestion:operatorImportDataset`, set a one-run budget with `leadership:setBudgetLimit`, set the provider key on that backend only, make one request from the signed-in UI, then delete the backend and checkout. Open the account from the directory; the account route takes the database id, not the ACO id.

Everything marked **YOU** is a manual step for the project owner. Never paste secret values into chat, issues or commits; they live only in `.env.local` (git-ignored) and the Convex deployment's environment variables.

## Authenticated smoke test (manual, signed-in local workspace)
Browser verification by the owner. The automated suites cover the same logic in code and the fixture preview covers the layout, but only this checklist exercises the real signed-in workspace. **Do not** run paid research or discovery, create people in real ACOs, or add users or workspaces. Network and deletion checks were done earlier and are not repeated unless a regression is suspected. Start the Convex backend and `bun run dev`, then sign in at `http://localhost:3000`. Pick one account that already has research (for example the MVP demo account A1033) and use it throughout.

| # | Steps | Expected |
|---|---|---|
| **A. Access and directory** | Sign in. Open **Overview**, then **Accounts > All prospects** (`/prospects`). | Signed in as the existing admin; no "Fixture-backed preview" banner and no "Synthetic" labels; the directory lists the 511 imported ACOs with Observed fit and Evidence coverage columns; Overview shows real counts, no invented numbers. |
| **B1. Open the editor** | `/discovery` > **Edit strategy**. Scroll to **Qualification strategy**. | Six dimensions at 25, 20, 20, 15, 10, 10; "Active total 100 / 100"; a policy key (default `d22ff8067063` when no revision has been saved). Before changing anything, open `/prospects/A1033` and write down its Observed fit and Evidence coverage. |
| **B2. Disable and redistribute** | Untick **Timing enabled**. Then set **Operational need** to 30 and **Financial signals** to 25. | After unticking, the total drops to 90 / 100, a red alert appears and **Save strategy** is disabled (weights are never rebalanced for you). After the two edits the total is 100 / 100 and Save is enabled. The Timing row says "Disabled: not scored and not counted in coverage. The weight is kept." |
| **B3. Save and persist** | **Save strategy**. Reload the page and reopen **Edit strategy**. | A saved confirmation; after reload the same weights, Timing disabled, and a **new** policy key. |
| **B4. Scoring consistency** | Open the A1033 account page (from the directory row; the signed-in route takes the database id, so `/prospects/A1033` does not work there), `/prospects`, `/overview` and, if A1033 appears there, `/discovery` and `/shortlist`. | Every surface shows the same fit and coverage for the account; Timing is absent or "Disabled" and never counted as Unknown or zero. If A1033's evidence matches the fixture (Financial Moderate, Value-based care and Scale Strong, others Unknown) the expected result is coverage 55, fit 77, group Research required; if it differs, only compare surfaces with each other. |
| **B5. Reset** | `/discovery` > **Edit strategy** > **Reset defaults**. Reload. | Weights return to 25, 20, 20, 15, 10, 10 and Timing is enabled; this is recorded as a new revision (history is kept), not an empty table; the policy key is the default `d22ff8067063` again; A1033 shows the numbers you wrote down. |
| **C. Notes** | The A1033 account page (opened from the directory) > Overview > **Account notes** > **Add note**; type a plain-text note (no contact details); **Add note**. Reload. Use the row menu **Edit**, change it, **Save changes**. Reload. Row menu **Delete…** > **Delete note**. | The note shows "Manual context", author and date; it survives a reload; the edit persists; after deletion it is gone. Fit, coverage, dimensions, introductions and outreach are identical before, during and after (compare with your written numbers). A note containing an email address or phone number is refused. |
| **D. Approvals** | Before step B2, open `/outreach` and note each draft's badge (**Approved**, **Approval stale** or none). After B3 and again after B5, compare. | The approval is bound to the research run, the policy key, the score numbers and the eligible evidence. Expected: a draft approved under the **current** default shows Approved; after B3 (new policy key) it shows **Approval stale**; after B5 (default key restored, evidence unchanged) it returns to **Approved**. A draft approved before the freshness fix (when the default key was `2778b26ca31f`) is **already stale**, which is correct, not a defect. Do not re-approve unless you want to. Editing a draft's text also makes its approval stale. |
| **E. People & Introductions** | The A1033 account page (opened from the directory) > **People & Introductions**. | Layout matches the fixture screenshots: counts row (verified leaders, relevant stakeholders, candidates not counted), the provider-credit line, "Valley: not configured". In a real workspace with no discovery run (A1033 had none until the D52 test, and again after its cleanup) the empty states are honest: no people, no invented paths, no synthetic scenario, and "Find decision-makers" is unavailable or refused because the provider budget is zero. Do **not** click it with a budget configured. |
| **F. Populated synthetic demo** | `http://localhost:3000/dev-preview/demo`. The signed-in server returns 404 for preview routes by design. Next allows one dev server per checkout, so stop the signed-in `bun run dev` (by its process id), start `GS_DEV_PREVIEW=1 bun run dev` (PowerShell: `$env:GS_DEV_PREVIEW = "1"; bun run dev`), check the route, stop it, then restart the normal `bun run dev`. The Convex backend and its data are untouched. Alternatively use a separate clone. | One verified leader with evidence, candidates that are not counted, and three supported relationships plus one **Potential introduction** labelled as an association; each path opens **View evidence**; every person is labelled Synthetic; nothing saves. |

**Coverage by kind of check:** A to E are authenticated browser checks (owner, real workspace). F and the layout of E are covered by the fixture preview and the Playwright suite. Scoring, approvals, notes and permissions logic are covered by unit and backend tests (656) but not by a signed-in browser. Anything involving Sixtyfour, Valley or a hosted deployment is **not** covered here.

## 1. Convex (backend)
No account is required for local development. `bunx convex dev` runs a local backend at `http://127.0.0.1:3210` and writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` into `.env.local`. State lives in the git-ignored `.convex/` folder. (A free Convex cloud dev project also works: `bunx convex dev` offers a login. Not needed for the interview demo.)

## 2. Clerk (sign-in) — YOU
1. Create a free Clerk account and a **development** application (email code or Google sign-in is enough).
2. Clerk dashboard → **Integrations → Convex** (https://dashboard.clerk.com/apps/setup/convex) → activate, and copy the **Frontend API URL** (looks like `https://verb-noun-00.clerk.accounts.dev`).
3. Clerk dashboard → **API keys** → copy the publishable and secret keys into `.env.local`:
   ```
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=...
   CLERK_SECRET_KEY=...
   ```

## 3. Tell Convex who to trust and who may bootstrap — YOU (in your own terminal)
```
bunx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-frontend-api-url>
bunx convex env set BOOTSTRAP_ADMIN_EMAIL <the email you will sign in with>
```
`BOOTSTRAP_ADMIN_EMAIL` lets exactly that verified email create the workspace and become its first admin, once. Leave it unset to disable self-service bootstrap. If the Clerk token does not carry a verified email, use the operator fallback shown in the app's "Deployment owner" panel (`bunx convex run bootstrap:createWorkspaceWithAdmin ...`).

## 4. Run
```
bunx convex dev     # terminal 1 (keep running; if this is a fresh .convex folder, see Reinitialize below)
bun run dev         # terminal 2 → http://localhost:3000
```
Sign in → **Create workspace** → **Data sources**: **Import CMS roster**, then import the two enrichment datasets (PY2024 results and ACO participants), all admin-only. The server downloads the pinned CMS file from data.cms.gov, verifies its SHA-256, discards the 11 contact/address columns, validates every record and activates all 511 atomically. Then open **Prospects**.

Scripted alternative (no browser): `bunx convex run ingestion:operatorImportDataset '{"workspaceId":"<id>","datasetKey":"mssp_roster"}'`, then the same with `mssp_py2024_results` and `mssp_participants`. Each dataset is fetched from its pinned data.cms.gov URL and verified against its pinned SHA-256 before anything is stored. The participants file is about 5.9 MB; its fetch and parse run in the Node runtime.

## 5. Research, outreach and briefs (Blocks C-E)
Needs `ANTHROPIC_API_KEY` set on the Convex deployment (`bunx convex env set ANTHROPIC_API_KEY <key>`, in your own terminal; the key is read only inside the Node action and never stored or logged).
- **First sign-in after an offline setup:** if the local workspace was created offline (its only member is a placeholder identity), the first sign-in with the `BOOTSTRAP_ADMIN_EMAIL` account (verified email) adopts that workspace as admin and keeps all imported data. Nothing needs resetting.
- **Prospects → open an organization → "Research, signals and opportunities" → Run research.** Paid, explicit, one at a time; limits are enforced in the backend: total $5.00, a cumulative real-run allowance (`MAX_REAL_RESEARCH_RUNS`, currently 10; the stored workspace limit is raised with `research:setRunLimit`, see docs/BLOCK_L.md), 5 searches and 5 fetches per run. Remaining budget is shown on the button. **Outreach, approval and brief** tab: generate a draft (about $0.01), edit, approve (admin or reviewer), copy or download the brief. Nothing is ever sent.
- Scripted (no browser): `bunx convex run research:operatorStart '{"workspaceId":"<id>","externalId":"A1033"}'`, then `outreach:operatorRequestDraft` with the same arguments. Check spend in the `aiBudget` and `aiUsageEvents` tables.
- The fixture preview (`GS_DEV_PREVIEW=1 bun run dev`, `/dev-preview`) replays three recorded live runs (A1033, A2542, A4641) read-only, clearly labelled.

## Reinitialize the local backend (throwaway data only)
Local state is the git-ignored `.convex/` folder. To start clean: (1) stop every `convex dev` process; (2) delete `.convex/`; (3) run `CONVEX_AGENT_MODE=anonymous bunx convex dev --once` (it initializes the deployment, then stops at the auth-config check if the issuer is unset); (4) `bunx convex env set CLERK_JWT_ISSUER_DOMAIN <url>` (a placeholder such as `https://placeholder.invalid` is enough offline) and `BOOTSTRAP_ADMIN_EMAIL`; (5) `bunx convex dev`; (6) create the workspace and re-import the three datasets. `convex env set` fails on a fresh deployment until step 3 has run. Delete `.convex/` only after confirming it holds no data you need.

## Rules
- Roles and membership live in Convex tables, read server-side on every function; Clerk metadata is not trusted (D17). Non-members get NOT_FOUND, so workspace existence is not disclosed.
- No development auth bypass exists. The fixture preview (`GS_DEV_PREVIEW=1`, development only, 404 in production builds) never reads Convex data or credentials.
- Tests use `convex-test` with simulated identities: no network and no keys. The offline gate includes a secret and contact-data scan.

## Research validation record (D51, 2026-12-21)

Standalone live validations ran outside the application (no Convex writes, no application budget ledger) through the production provider, validation, verification, attribution and qualification code, with limits unchanged (5 searches, 5 fetches, 12,000 output tokens, 150 s, no retries), an independent cap of four provider requests per run and a cumulative $1.00 allowance. The allowance is an estimate enforced between requests, not a guarantee: a request is refused when spend plus a $0.62 per-request bound would pass $1.00, the largest observed request cost $0.2232, and the documented theoretical worst case is $0.97. Total spend for the D51 validation runs: A1033 two runs ($0.3894 together), A1001 $0.2481, A4604 $0.0610.

| Account | Evidence availability | Searches / fetches | Findings | Verified facts | Eligible | Feeding a dimension | Cost |
|---|---|---|---|---|---|---|---|
| A1033 (original prompt, stored run) | parent-system material | 2 / 0 | 8 | 0 | 0 | 0 | $0.102 |
| A1001 PBACO Holding | first-party pages | 1 / 3 | 3 | 3 | 0 | 0 | $0.2481 |
| A4604 Caravan Collaborative Pathways | sponsor-level material only | 1 / 0 | 1 (low-confidence inference) | 0 | 0 | 0 | $0.0610 |

- **A1001 is a potential false-negative limitation.** All three findings were verified facts from the ACO's own website, and all three were rejected as `unresolved` because the cited excerpts did not name the ACO or its ID (they named individuals, product names and measures). This is the attribution rule working as written, and it also shows the rule can reject genuine first-party evidence. It is not weakened and no first-party-domain exception exists; whether to add one is an open decision (it needs a reliable website field).
- **Do not confuse the A1001 figures.** The stored A1001 production run originally had **0** eligible findings (no `web_fetch` calls, so every excerpt was `page_not_retrieved`). Two findings (f6 and f8) became eligible only after the operator re-verification script (`scripts/verify-research.ts`) fetched their pages and stored `refetch` rows. The live run above is a separate, new run with different findings; it is not a re-score of the stored run. The stored run's score is unchanged by D51 (fit 80, coverage 50).
- **A4604 returned insufficient evidence, which is a valid outcome.** The model found no ACO-specific evidence, fetched nothing, and reported one low-confidence inference about the management company as context.
- Fit and coverage did not move from the CMS-only values (80 and 50) in either run, so these runs show that the safeguards do not manufacture evidence; they do not show an improvement in scores.
- Replay of an earlier A1033 live response (offline, validated-result level) showed the Need safeguard changing the outcome from Strong (fit 87, coverage 75) to Unknown (fit 80, coverage 50) when the label is `reported_measure` or `unspecified`, and leaving it unchanged when `documented_need`.

## Known setup and deployment limitations
- The credential-free demo was verified from an isolated local clone, but setup has not been validated on a completely fresh machine, and signed-in setup was not re-run from a clean clone.
- Convex cloud is blocked, so only the local anonymous deployment has been used. Workflow concurrency of two on a cloud backend is unverified.
- The signed-in app needs your own Clerk development application; there is no development auth bypass.
- Whether your Clerk session token carries `email` and `email_verified` (used by first-admin bootstrap) depends on your Clerk configuration; the operator fallback in the app covers it.
- Hosting publicly is blocked on retention, privacy and commercial authorization (D12).
