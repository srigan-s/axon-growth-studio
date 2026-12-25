# Growth Studio V2: Technical Implementation Plan (M1, finalized 2026-12-18)

> **Technical contracts and milestone log.** Planning sections (before each "as built" note) describe intent and can differ from the final code; the "as built" sections, [DECISIONS.md](DECISIONS.md) and the source win. Where a planning section conflicts with a later decision (for example D48 to D50 on scoring), the later decision applies. Not described here but built: M4.1 to M4.5.
>
> **Planned names that differ from the build:** `domain/signals/registry.ts` is `domain/qualification/evidence.ts` with `domain/research/types.ts`; `convex/people.ts` is `convex/leadership.ts` with `convex/lib/peopleRead.ts`; `e2e/people.spec.ts` is `e2e/preview.spec.ts`; `app/_components/IntroPathCard.tsx` is `IntroductionsSection.tsx`; the `docs/screenshots/v2-after/` folder was not created (V2 captures are the `v2-*` files in `docs/screenshots/`).

Status (as of 2026-12-20): M1 to M4.5 are implemented on branch `feat/v2-growth-studio` and locally verified; M5 (verification and documentation) is in progress. Sections below were written as plans and gained "as built" notes. Authority order (CLAUDE.md, D32): `CLAUDE.md`, `docs/V2_SPEC.md`, `docs/DECISIONS.md` (D32-D44 record the decisions below), this plan, then the baseline documents. This plan adds contracts and sequencing only; it does not change approved product decisions. Tags: **[DECISION D##]** is resolved and recorded; **[ASSUMPTION]** is an implementation assumption to verify; **[DEPENDENCY]** is unresolved and outside the codebase (see section 6).

Schedule anchor (today is Fri 2026-12-18): build **Fri 12/18 and Sat 12/19**, code freeze **Sat 20:00**; **Sun 12/20 is verification, documentation and technical mastery only (no features)**; Mon 12/21 morning rehearsal; walkthrough Mon 12/21 noon (D43).

### Data modes (D33), stated once
- **Real:** decision-makers come from Sixtyfour Company Intelligence plus first-party verification (this is the intended integration and the critical path).
- **Real, manual:** introduction edges entered by a user through the same validated mutation.
- **Synthetic:** labelled test data for unit, convex and e2e tests and for the preview. Synthetic edges connect only synthetic professionals and never attach to a CMS ACO or a real person in the live database.
- **Valley:** `not_configured` until authorized access and API capabilities are confirmed.
- **Fixture provider:** a test double and offline fallback for the Sixtyfour adapter, never a replacement for it.

---

## 0. Baseline

| Item | Finding |
|---|---|
| Branch / HEAD | `main` @ `330dc1f` (merge of PR #3, v2 baseline test stability) |
| Working tree | `M CLAUDE.md` (engineering and design principles added, +43 lines); `?? docs/V2_SPEC.md` (new). Both are preserved untouched. Untracked artifacts from this plan: `docs/V2_IMPLEMENTATION_PLAN.md`, `docs/screenshots/v2-baseline/` |
| Existing extension points | `convex/importWorkflow.ts` (`WorkflowManager`, `retryActionsByDefault: false`); `convex/researchWorkflow.ts` + `researchActions.ts` (paid step with `retry:false`); `convex/research.ts` `beginRun` (freshness check, budget reserve, run row, workflow start, audit); `convex/lib/auth.ts` `requireMember`/`audit`; `convex/lib/review.ts` `applyDecision`; `convex/lib/fetchBounded.ts` + `domain/research/verification.ts` (bounded fetch, excerpt verification); `domain/research/evidence.ts` + `attribution.ts` (eligibility); `domain/qualification/{policy,score}.ts`; `app/_components/StageNav.tsx` (`TabKey`, `TabBar`); dev-preview routes and `app/_lib/devPreview.ts` |
| Reusable without change | ACO identity (`organizations`, key `mssp:<aco_id>`), memberships and roles (`admin`/`analyst`/`reviewer`), `auditEvents`, roster cell `aco_public_reporting_website` (already allow-listed and stored in `sourceRecords`; no importer change needed), `@convex-dev/workflow` 0.5.1 and `@convex-dev/workpool` 0.5.1 (both already pinned) |

### Conflicting legacy instructions and documentation (reported, not silently resolved)

1. `CLAUDE.md` line 2 said "Current phase: MVP Block B ... authorized on branch feat/phase-1b-foundation", "Later blocks ... NOT authorized" and "Out of scope: ... external contact enrichment". **RESOLVED (D32):** line 2 now authorizes V2 on `feat/v2-growth-studio`, defines the documentation hierarchy and lists what stays out of scope; the Engineering and Product Design Principles section is unchanged.
2. `docs/API_CONTRACTS.md` lines 16-18 define `contacts.upsert`, `contacts.verify` and `drafts.generate(contactId?)`. V2 replaces the contact model with professionals, affiliations and claim-level evidence. Reconcile at the end of M2/M3.
3. `docs/DATA_SOURCES.md` "Contact-field exclusion" and `docs/THREAT_MODEL.md` rows 13/18 forbid contact columns at ingestion. V2 keeps that rule (no email, phone or address anywhere) but adds persisted named professionals and provider-sourced data. Add provider-data rows, suppression and deletion to THREAT_MODEL. CMS roster columns that carry names (`aco_exec_name`, `aco_medical_director_name`) stay excluded; V2 uses the fetched public reporting pages instead (see 2.4).
4. `docs/PRD.md` line 9/19 describes V1 "public professional contact research" with P06 "Resolve contact". Add a short V2 pointer, no rewrite.
5. Terminology collision: the app's "Discovery" (Accounts, `DiscoveryView`) means selecting accounts to research. V2 "decision-maker discovery" is a different action. Plan: keep "Discovery" for accounts; name the new action **"Find decision-makers"** in UI and `leadership*` in code.

---

## 1. Recommended architecture in one page

- **Pure domain first.** New `domain/people/*`, `domain/network/*`, `domain/signals/*`; qualification stays in `domain/qualification/*` and takes the active policy as an argument. No provider, UI or Convex imports in `domain/` (enforced by the existing `tests/domain-independence.test.ts`).
- **Eligibility, introduction paths, dimension statuses, shortlist membership and coverage counts are derived at read time** from authoritative rows. Nothing derived is stored.
- **One workflow per ACO** (`leadershipDiscovery`), started from a mutation exactly like `research.beginRun`: freshness check, budget reservation, run row, workflow start, audit. A batch is N independent runs sharing a `batchKey`, so partial failure is naturally per ACO.
- **Concurrency 2** via a dedicated named Workflow component instance (`app.use(workflow, { name: "peopleWorkflow" })`) whose `WorkflowManager` sets `workpoolOptions.maxParallelism: 2`. This is Workpool-owned concurrency (D22), no custom lease logic and no new dependency. **[ASSUMPTION]** a named instance gets its own pool; verify in a 30-minute spike at the start of M2.3. Fallback: sequential waves of 2 started by `onComplete` handlers.
- **Provider calls are idempotent and safe to retry**: Sixtyfour `Idempotency-Key` = `gs-<leadershipRunId>`, so a retried POST returns the same job without a new charge (verified in the docs; same key with a different body returns 409). Workflow transient retry is therefore enabled for this step only, unlike research.
- **Evidence over confidence.** Provider `enrichment_confidence_score` is stored for display only and never enters eligibility.
- **One network model for all sources.** Manual, synthetic and future Valley data all write `networkEdges` through the same validated mutation and are read by the same traversal and UI. Valley is a stub that reports `not_configured`.
- **Live and preview share domain logic and components.** Preview adds fixture data only (`fixtures/people/synthetic-v2.json`, clearly labelled synthetic). Real provider results are never committed.

---

## 2. Technical contracts

### 2.1 Ownership of entities, states and rules

| Entity / rule | Single authority | Derived elsewhere (never stored) |
|---|---|---|
| ACO identity | `organizations` (CMS) | everything references `organizationId` |
| Non-ACO organizations (parents, sponsors, management companies) | `externalOrganizations` (new) | never written to `organizations` |
| Person identity | `professionals` | duplicate hints |
| Role and employer claims | `affiliations` | eligibility class |
| Evidence for a claim | `evidenceClaims` | verification badges |
| Discovery execution and spend | `leadershipRuns` + `providerBudgets` | batch progress |
| Relationships | `networkEdges` | introduction paths and ranking |
| Current shortlist membership | `accountStates` (saved or escalated) | the `shortlist` table is legacy (see 2.12) |
| Review history | `accountReviews` (append-only, unchanged) | |
| Account notes | `accountNotes` (new) | never read by scoring |
| Qualification weights and semantics | `workspacePolicies` (new, one active) | dimension statuses, fit, coverage, disposition |
| Signal definitions | `domain/signals/registry.ts` (code) | `docs/SIGNAL_REGISTRY.md` is its human-readable twin |

### 2.2 Convex schema (new tables; existing tables unchanged except where stated)

All new tables carry `workspaceId` and every function calls `requireMember`/`assertOwned`. Timestamps are epoch ms. Money-like quantities are integers (credits in tenths).

```ts
// convex/lib/peopleValidators.ts
originV            = union("provider","first_party","manual","synthetic")
roleCategoryV      = union("executive","operational","clinical","other")
relationshipV      = union("aco_leadership","aco_employee","parent_or_sponsor","management_company","participant","unclear")
claimTypeV         = union("identity","role","affiliation","responsibility")
sourceKindV        = union("first_party","official","provider","third_party")
verificationV      = union("verified","reviewer_confirmed","excerpt_not_found","page_not_retrieved","unsupported_format","not_checked")
reviewStateV       = union("unreviewed","confirmed","rejected")
employerV          = union(object({kind: literal("cms"), organizationId: id("organizations")}),
                           object({kind: literal("external"), externalOrganizationId: id("externalOrganizations")}))
```

```ts
externalOrganizations: { workspaceId, name, normalizedName, kind: union("parent","sponsor","management_company","participant","other"), createdAt }
  .index("by_workspace_name", ["workspaceId","normalizedName"])

professionals: {
  workspaceId, displayName, normalizedName,
  profileUrl?: string,            // public professional profile URL as given; never fetched
  profileKey?: string,            // canonical "linkedin.com/in/<slug>" (lowercase, no query/slash/locale)
  kind: union("external","beacon_member"), origin: originV,
  identityConflictOf?: id("professionals"),   // set when a profile key matched but names were incompatible
  suppressedAt?: number, createdBy, createdAt, updatedAt }
  .index("by_workspace_profile", ["workspaceId","profileKey"])
  .index("by_workspace_name",    ["workspaceId","normalizedName"])
  .index("by_workspace_kind",    ["workspaceId","kind"])

affiliations: {
  workspaceId, professionalId: id("professionals"),
  targetOrganizationId: id("organizations"),   // the ACO this claim is about
  employer: employerV,                          // where the person is employed (may differ from the ACO)
  title: string, roleCategory: roleCategoryV, relationship: relationshipV,
  reviewState: reviewStateV, reviewedBy?, reviewedAt?,
  observedAt: number, lastVerifiedAt?: number, runId?: id("leadershipRuns"), origin: originV }
  .index("by_workspace_target", ["workspaceId","targetOrganizationId"])
  .index("by_professional",     ["professionalId"])

evidenceClaims: {
  workspaceId, affiliationId: id("affiliations"), claimType: claimTypeV, sourceKind: sourceKindV,
  url: string, domain: string, excerpt: string /*<=280, contact patterns stripped*/,
  verification: verificationV, checkedAt: number, providerConfidence?: number /*display only*/, runId? }
  .index("by_affiliation", ["affiliationId"])

leadershipRuns: {
  workspaceId, organizationId, batchKey: string, requestKey: string /*idempotent click*/,
  provider: union("sixtyfour_company_intelligence","fixture"),
  status: union("queued","running","completed","partial","failed","skipped_fresh","skipped_budget"),
  providerJobId?: string, reservedTenths: number, creditTenths: number,
  counts?: { leads: number, accepted: number, rejected: number },
  errorCode?: string, workflowId?: string, startedBy, startedAt, completedAt? }
  .index("by_workspace_time", ["workspaceId","startedAt"])
  .index("by_org_time",       ["organizationId","startedAt"])
  .index("by_workspace_request", ["workspaceId","requestKey"])
  .index("by_batch", ["workspaceId","batchKey"])

providerBudgets: { workspaceId, provider: literal("sixtyfour"), limitTenths, spentTenths, reservedTenths, updatedAt }
  .index("by_workspace_provider", ["workspaceId","provider"])     // default limit 0 = live calls disabled

suppressions: { workspaceId, keyKind: union("profile","name_employer"), keyHash: string /*sha256*/, reason?, createdBy, createdAt }
  .index("by_workspace_key", ["workspaceId","keyKind","keyHash"])

networkEdges: {
  workspaceId, pairKey: string /*"<minId>|<maxId>"*/, aId, bId: id("professionals"),
  kind: union("relationship","association"),
  strength?: union("strong","established","connected"),                       // required iff relationship
  associationType?: union("shared_current_employer","board_service","documented_collaboration"), // required iff association
  basis: union("manual_assertion","valley_connection","documented_public_source","synthetic_fixture"),
  provider: union("manual","synthetic","valley"),
  evidenceUrl?: string, note?: string /*<=280*/, observedAt, lastConfirmedAt, endedAt?, createdBy, createdAt }
  .index("by_workspace_pair", ["workspaceId","pairKey"])
  .index("by_workspace_a", ["workspaceId","aId"]).index("by_workspace_b", ["workspaceId","bId"])

accountNotes: { workspaceId, organizationId, body: string /*<=2000*/, createdBy, createdAt, updatedAt }
  .index("by_workspace_org_time", ["workspaceId","organizationId","createdAt"])

workspacePolicies: {
  workspaceId, version: number, key: string /*policy identity, see 2.9*/,
  weights: object({need, financial, vbc, readiness, scale, timing: number}),   // integers, sum 100
  semanticsVersion: string, signalRegistryVersion: string,
  status: union("active","retired"), createdBy, createdAt, activatedAt? }
  .index("by_workspace_status", ["workspaceId","status"]).index("by_workspace_version", ["workspaceId","version"])
```

**Invariants (enforced in mutations; Convex indexes are not unique constraints):**
- One `professionals` row per `(workspaceId, profileKey)`; one `affiliations` row per `(professionalId, targetOrganizationId, employer)`; one `networkEdges` row per `(pairKey, kind, associationType)` that is not ended; one active `workspacePolicies` row per workspace.
- `networkEdges`: `aId ≠ bId`; both professionals exist, are not suppressed, and share the workspace; `relationship` requires `strength`, forbids `associationType`; `strength = "strong"` additionally requires supporting evidence (an `evidenceUrl` or an interaction `note` of at least 20 characters) **and** reviewer confirmation (`confirmedBy`, whose admin/reviewer role the mutation checks, plus `lastConfirmedAt`); evidence alone never establishes a strong tie; `association` requires `associationType` and `evidenceUrl`, forbids `strength`. `provider = "synthetic"` requires **both** endpoints to have `origin = "synthetic"`, and `provider = "manual"` forbids synthetic endpoints (D33), so no relationship can be fabricated about a real person. `lastConfirmedAt` is set at creation and advanced only by an authenticated `confirmEdge` mutation, never by an import. Broad industry membership and shared university are not representable by design.
- `provider = "valley"` is rejected (`not_configured`) until authorized access and API capabilities are confirmed **[DEPENDENCY]**.
- `leadershipRuns.requestKey` unique per workspace (retried clicks return the same run). Invalid arguments fail with `INVALID_INPUT`, cross-workspace access with `NOT_FOUND` (existing convention).

**M2.1 as implemented (deviations from the contracts above; the code is authoritative):**
- `externalOrganizations` deferred (no P0 need): an affiliation stores `employerName` and `employerNormalized`. `accountNotes` and `workspacePolicies` are M4.
- `affiliations.relationship` and `lastVerifiedAt` are not stored; both are derived from claims in `domain/people/eligibility.ts`. The relationship enum is `aco_leadership | aco_employee | affiliated | unclear`.
- Reviewer confirmation fields (`confirmedBy`, `confirmedAt`) live on `evidenceClaims`.
- Verification record: the full `bun run test` after M2.1 ended with 380 of 381 passing; `convex/ingestion.test.ts` ("does not leak excluded values...") hit its 120 s timeout, and the run reported about 2 hours of wall time. The file passed 25 of 25 when rerun alone. Machine suspension is a possible but unconfirmed explanation; no test or timeout setting was changed.
- (Correction 2026-12-18) `strong` edges require evidence plus reviewer confirmation (`confirmedBy`, date); stale evidence yields `candidate`, never `relevant_stakeholder`.
- An `unclear` relationship yields `candidate` (not `excluded`); `excluded` is suppressed, rejected, or an irrelevant role.
- Synthetic isolation is a pure rule (`originAllowedForTarget`, synthetic ACO ids are `SYN-*`); the mutation-level guard against attaching synthetic people to a real organization row lands with the M2.2/M3.1 mutations.
- D34/D35 thresholds and ranking semantics stay provisional until M4; CMS completeness is a data-availability property and is never buying intent.

### 2.3 Identity resolution and deduplication

1. Canonicalize: `profileKey` from a public profile URL (host+path lowercase, strip query, trailing slash and country subdomain). `normalizedName`: lowercase, strip honorifics and credentials (Dr, MD, MBA, FACHE...), collapse punctuation and middle initials.
2. Resolve in order: (a) exact `profileKey` **and compatible names** (same normalized surname and a matching first name or initial); a profile-key match with incompatible names creates a separate professional and an `identity_conflict` flag instead of a merge, so a wrong provider URL cannot attach evidence to the wrong person; (b) same `normalizedName` **and** an existing affiliation to the same `targetOrganizationId`; (c) otherwise create a new professional. **Never merge on name alone across organizations** (D36).
3. Same name, different organization is kept as two professionals; the UI shows a derived "possible duplicate" hint (grouped by `normalizedName`), and an admin can merge manually (merge = re-point affiliations, claims and edges, delete the loser, audit). Merge UI is a stretch item.
4. Before insert: check `suppressions` (profile hash, then name+employer hash). A suppressed key is skipped silently and counted in `counts.rejected`.

### 2.4 Evidence eligibility (deterministic; provider confidence never used)

Source classification by domain (`domain/people/sources.ts`): `first_party` = same registrable domain as the ACO's `aco_public_reporting_website` roster cell or its site; `official` = `.gov` and CMS domains; `provider` = a URL only the provider cited, including all LinkedIn URLs; `third_party` = everything else. LinkedIn is **never fetched** (no scraping).

Role category from a registry of title patterns (`domain/people/roles.ts`): executive (CEO, President, Executive Director, ACO Executive), operational (COO, population health, care management, value-based care, ACO operations, network, analytics), clinical (CMO, Chief Clinical Officer, Medical Director, Quality Assurance/Improvement, clinical quality), else `other` (for example Compliance Officer, Executive Assistant).

| Class | Rule (all required) |
|---|---|
| **verified_leadership** | affiliation `reviewState ≠ rejected`; `roleCategory ≠ other`; relationship `aco_leadership` or `aco_employee` **or** a first-party/official claim that names the person in an ACO role regardless of employer; and at least one claim of type `role` or `responsibility` with `sourceKind ∈ {first_party, official}` and `verification ∈ {verified, reviewer_confirmed}`; evidence observed within 12 months |
| **relevant_stakeholder** | credible identity (`profileKey` present or a first-party claim); a current-role claim with a source URL; a documented connection to the ACO or an affiliated organization (relationship not `unclear`, with a URL); functional responsibility (`roleCategory ∈ {operational, clinical}` or title matches the Beacon-relevant function registry); `reviewState ≠ rejected` |
| **candidate** | anything provider-only or unverified; shown, labelled, never counted or used for paths |
| **excluded** | suppressed, rejected, `roleCategory = other` without a relevant function, or relationship `unclear` |

**No-promotion invariants (D36, each covered by a unit test):**
1. Provider output (`relationship_to_aco`, `organization`, confidence) can only annotate or demote. `affiliations.relationship` is derived: it defaults to `unclear`, and only a first-party or official claim can set `aco_leadership` or `aco_employee`.
2. Machine verification and reviewer confirmation are distinct (`verified` vs `reviewer_confirmed`); a confirmation records actor, time and a source URL and cannot be created without a URL.
3. Evidence older than 12 months establishes nothing: stale claims stay attached as history, the person is a `candidate` (reason `evidence_stale_reverification_required`) until a source is re-verified or a reviewer re-confirms, and a candidate is never an introduction target.
4. A `candidate` is never counted in coverage, never used for introduction paths and never labelled a decision-maker in the UI or in any export.
5. An introduction path, intermediary or association never changes the target's eligibility class.
6. Rejected, suppressed or conflicted identities (`identityConflictOf` set and unreviewed) are capped at `candidate` and excluded from paths. Only an authenticated reviewer action that records actor and time clears the conflict; no ingestion, merge or re-run clears it.

Hypothetical example: an officer employed by a management company but listed on the ACO's own reporting page in an ACO role is `verified_leadership` for that ACO with `employer = external(management_company)`, which keeps identity, employer and ACO responsibility as separate fields. A director found only on a professional-network profile is a `candidate` until a reviewer confirms or a first-party page names them.

### 2.5 First-party verification (reuses `fetchBounded` and `domain/research/verification.ts`)

For each lead: fetch the ACO reporting page and any first-party/official URL the provider cited (bounded, existing SSRF and size guards). A claim is `verified` when all name tokens (first and last) appear within 160 characters of a role phrase matching the claimed title family. The stored excerpt is the surrounding 140 characters with email and phone patterns stripped (`<=280`). Outcomes follow the existing vocabulary; add `reviewer_confirmed` (a reviewer asserts a claim whose source cannot be machine-checked).

**[DECISION D39] PDFs.** PBACO's reporting source is a PDF and `verification.ts` returns `unsupported_format` for non-text. Recommended: **no new dependency**; HTML sources are machine-verified, PDFs show "source not machine-checkable" and can be `reviewer_confirmed` in the People tab. Alternative: add a pinned PDF text extractor (needs rationale, approval and lockfile change). Check first whether PBACO's `/reporting` HTML page lists the same leaders.

### 2.6 Sixtyfour adapter contract

```ts
// domain/people/provider.ts (types only; no I/O)
interface LeadershipProvider {
  discover(input: { organization: { externalId: string; name: string; reportingUrl: string|null; aliases: string[] };
                    idempotencyKey: string }): Promise<ProviderOutcome> }
type ProviderOutcome =
  | { ok: true,  jobId: string, creditTenths: number, leads: ProviderLead[], references: Record<string,string> }
  | { ok: false, code: "auth"|"insufficient_credits"|"validation"|"rate_limited"|"unavailable"|"timed_out"|"job_failed"|"unexpected_charge",
      retryable: boolean, jobId?: string, creditTenths?: number }
type ProviderLead = { fullName, title, organization, relationship, profileUrl|null, sourceUrls: string[] }   // allow-listed only
```

- **Implementation** `convex/lib/sixtyfour.ts` (Node action; `fetch`, no SDK, no new dependency). `POST https://api.sixtyfour.ai/v1/companies/intelligence` with the same non-contact request shape tested in Stage 1b (micro tier, `find_people: true`, explicit `people_fields`, `field_confidence: true`, `wait_seconds: 20`), `x-api-key` from `SIXTYFOUR_API_KEY` in the Convex environment (never in code, logs or the client), `Idempotency-Key`. Bounded poll of `GET /v1/jobs/{id}` honoring `next_poll_after` (capped at 5 s), total cap 90 s.
- **Response validation (trust boundary):** handwritten, key **allow-list** (`full_name, title, organization, relationship_to_aco, profile_url, source_urls`), drop everything else, reject any key matching `/e-?mail|phone|mobile|tel/i`, HTTPS-only URLs, length caps (name 120, title 200, excerpt 280), max 5 leads. The raw job payload is **never persisted**; only validated leads, `jobId`, credits and counts.
- **Failure handling:** `auth`/`insufficient_credits` halt the whole batch (`skipped_budget` for unstarted runs); `validation` (422) fails the run with no retry (free); `rate_limited`/`unavailable`/network use Workflow retry (idempotency-safe, max 3, backoff 2 s base 2); poll timeout marks `partial` with `providerJobId` retained so a free "Check again" poll can complete it; **any `charge_credits` above the tier price (0.3) is `unexpected_charge`: stop the batch, audit, do not retry.**
- **People Search** is an explicit fallback only: a separate, off-by-default admin action using nested DSL filters (tested syntax from Stage 1b), capped at 3 rows (0.3 credits), writing candidates only. **[ASSUMPTION]** deferred unless time allows (P2).
- **Fixture adapter** `FixtureLeadershipProvider` returns synthetic leads keyed by ACO ID, used by unit tests, convex-test, e2e and preview. No live call without a configured budget (`providerBudgets.limitTenths > 0`).

### 2.7 Discovery orchestration, caching, budget

- `leadership.start({ organizationId, refresh?, requestKey })` and `leadership.startBatch({ organizationIds (<=10), requestKey })`: roles `admin`/`analyst`. Per ACO: skip with `skipped_fresh` if a `completed|partial` run exists within **30 days** and not `refresh`; else reserve `reservedTenths = 5` (0.5, conservative against a 0.3 price) from `providerBudgets`, insert the run, start the workflow, audit `leadership.started`. Insufficient budget → `skipped_budget` (no workflow). Settle on completion: `spentTenths += creditTenths`, release the remainder.
- **Workflow steps:** (1) fetch first-party reporting page (action); (2) provider call (action, retry on transient only); (3) verify leads against fetched pages (action); (4) one mutation `upsertLeadershipResult` does suppression check, identity resolution, affiliation and claim inserts atomically and marks the run. Convex transaction limits are respected by capping 5 leads and 4 claims each.
- Budget cap for V2 (**D41**): `limitTenths = 100` (10.0 credits) for the whole V2 demo; The earlier feasibility experiment consumed part of an earlier cap outside the app.
- **[DEPENDENCY]** live runs need `SIXTYFOUR_API_KEY` set in the Convex deployment environment by the owner (it currently exists only in the terminal environment).

### 2.8 Network provider contract and introduction paths

```ts
// domain/network/types.ts
interface NetworkProvider { id: "manual"|"synthetic"|"valley"
  status(): "available"|"not_configured"
  listEdges(scope: { professionalIds: string[] }): Promise<NetworkEdgeInput[]> }   // same shape as networkEdges minus ids
```
`manual` is DB-backed (UI form, admin/analyst), `synthetic` loads the labelled fixture through the same mutation, `valley` returns `not_configured`. All edges land in `networkEdges` and everything downstream reads only that table.

**Beacon side.** Beacon team members are `professionals` with `kind = "beacon_member"` (workspace-scoped, up to 50). Per D33: the live app uses real Beacon members only if the owner enters them manually (blocker B2); synthetic members exist only in the preview fixture and tests.

**Path categories (derived, `domain/network/paths.ts`):**
1. `direct`: beacon_member —relationship→ target.
2. `one_intermediary`: beacon_member —relationship→ X —relationship→ target, X external, X ≠ target ≠ member.
3. `potential`: beacon_member —relationship→ X, and X —association→ target (shared current employer, board service or documented collaboration, with evidence URL). Labelled "Potential introduction"; never described as a relationship between X and target.

A path is eligible only if every edge is active (no `endedAt`), the target is `verified_leadership` or `relevant_stakeholder`, and no professional on it is suppressed.

**Bounded traversal.** For each eligible target (at most 20 per ACO): `N1` = relationship neighbors of all beacon members (cap 500 edges per member via the `by_workspace_a/b` indexes); `E(T)` = edges of the target (cap 200). Direct = `T ∈ N1`; one-intermediary = `N1 ∩ neighbors(T)`; potential = `N1 ∩ associates(T)`. Work is `O(|N1| + |E(T)|)` per target, no recursion, no depth parameter. If a cap truncates, the result carries `truncated: true` and the UI says so.

**Ranking: lexicographic, no numeric relationship score.** Ordered keys:
1. **Evidence class:** relationship paths (`direct`, `one_intermediary`) before `potential` (a potential path is not evidence of a relationship).
2. **Weakest-link strength:** `strong` > `established` > `connected`, taken as the minimum over the path's relationship edges.
3. **Fewer intermediaries:** direct before one-intermediary.
4. **Target relevance:** `verified_leadership` before `relevant_stakeholder`, then role category order executive, operational, clinical (**D37**).
5. **Freshness:** `lastConfirmedAt` of the oldest edge on the path, newer first; edges older than 18 months are flagged "stale" and sort after fresh edges at the same level.
6. **Stable tie-break:** `pathKey = memberId|intermediaryId|targetId` ascending.

**[DECISION D37]** Keys 2 and 3 follow the spec's order (strength, then intermediaries). Consequence: a `connected` direct path ranks below a `strong`+`strong` one-intermediary path.

**Worked example (synthetic; preview fixture and tests only):** members `BM-1`, `BM-2`; ACO A1033 targets `T-exec` (verified, executive) and `T-med` (verified, clinical); intermediaries `X-1`, `X-2`.

| Path | Edges | Class | Weakest | Hops |
|---|---|---|---|---|
| P1 BM-1 → T-med | strong | relationship | strong | 0 |
| P2 BM-2 → X-1 → T-exec | strong, strong | relationship | strong | 1 |
| P3 BM-1 → T-exec | connected | relationship | connected | 0 |
| P4 BM-1 → X-2 ~ T-exec | strong; association (board service) | potential | n/a | 1 |

Order: P1 (strong, 0 hops) → P2 (strong, 1 hop) → P3 (connected) → P4 (potential, always last). Between P1 and P2 the hop count decides; if P1 were `connected`, P2 would outrank it (the decision above). If two paths tie on keys 1-5, `pathKey` decides.

### 2.9 Qualification dimensions, scoring, coverage and dispositions (v3, D34; full implementation is post-demo except the M4.2a ranking and disposition change)

Policy identity: `key = sha256(canonicalJSON({semanticsVersion, signalRegistryVersion, weights})).slice(0,12)`. Changing weights, criteria or the signal registry changes the key. Existing rows keep their legacy `policyVersion` string (`mvp-2026-12-v2`); new rows store the key in the same field. Existing approvals and drafts are never rewritten (existing approval safeguard preserved).

**Statuses:** `strong`, `moderate`, `not_met`, `unknown`. Mapping `m`: strong = 100, moderate = 50, not_met = 0; unknown is excluded from observed fit and from coverage.

```
coverage      = sum of weights of dimensions whose status is not unknown        (0-100)
numerator     = sum(weight * m(status)) over known dimensions                   (integer)
observedFit   = round-half-up(numerator / coverage)     shown only when coverage >= 30
lowerBound    = numerator / 100            upperBound = lowerBound + (100 - coverage)
```

| Dimension | Strong | Moderate | Not met | Unknown |
|---|---|---|---|---|
| Financial capacity (CMS) | verified `funding_or_investment` signal (direct, dated <=12 mo) on top of positive savings | PY2024 earned savings > 0 | PY2024 result < 0 (shared losses owed), **D34** | no PY2024 record, suppressed, or exactly $0 |
| Value-based care (CMS) | >=1 differentiator: two-sided risk (PY2024), AIM, Advance Payments, PC Flex, AIP or PSS | active MSSP baseline only | none (unreachable) | not on active roster |
| Scale (CMS) | >= 50,000 assigned beneficiaries (PY2024) | 5,000-49,999 | 1-4,999 | no record or N_AB < 1 |
| Need, Readiness, Timing (research) | >=1 **eligible** fact (direct attribution, verified excerpt, dated within the signal's window) whose registry entry allows Strong | >=1 eligible fact otherwise (participant attribution, or the signal is capped at Moderate) | none (unreachable from public research; stated in methodology) | no eligible fact |

Source count no longer changes a status. Corroboration is displayed as an evidence note, not scored. Negative savings are scored only as Financial capacity (not met) and never as Need.

**Dispositions (every one reachable):**
1. `historical_only`: not on current roster.
2. `research_required`: coverage < 70.
3. `priority_for_review`: coverage >= 70, Financial and Need known, observed fit >= 75.
4. `potential_fit`: coverage >= 70 and observed fit 50-74, or Financial/Need unknown at coverage >= 70.
5. `nurture`: coverage >= 70 and observed fit < 50.

**Reachability proof (current code cannot reach its top state; max is 72.5 against a cutoff of 80):** A1033 CMS facts from the fixture: earned savings $51,986,107 (Financial Moderate), Two-Sided (VBC Strong), 134,269 beneficiaries (Scale Strong). CMS-only: coverage 50, numerator = 20·50 + 20·100 + 10·100 = 4,000, observed 80, lower 40, upper 90, disposition `research_required`. Add Need Strong (25·100), Readiness Moderate (15·50), Timing Strong (10·100): coverage 100, numerator 4,000 + 2,500 + 750 + 1,000 = 8,250, observed **82.5, shown as 83**, `priority_for_review`. All four score-driven dispositions reachable; tests will assert each.

**Ranking (D35; replaces `compareQualification` and `compareCandidates`, one shared comparator).** Coverage and fit stay separate quantities; coverage is neither folded into fit nor used as a score multiplier. Order: (1) **CMS-complete first**: financial, VBC and scale all known (a property of the evidence, so it stays valid when weights change); (2) observed fit descending; (3) coverage descending; (4) ACO ID ascending. No scale or savings tie-break, and the lower bound is shown but never used for ordering.

Concrete examples. (a) A1033, A4604 ($127,143,802; 328,733 beneficiaries) and A1001 PBACO ($107,895,330; 116,175) all score Moderate/Strong/Strong on CMS data: 80, coverage 50, three-way tie. Current code orders them by assigned beneficiaries (Caravan first); V2 orders them by ACO ID and shows actionability (verified decision-makers, introduction paths) beside the score. (b) An account researched to Need Moderate and Readiness Moderate has fit 66.7 at coverage 90 and ranks below the unresearched 80 at coverage 50: evidence volume never raises rank. (c) An account with no PY2024 record knows only VBC (Strong): fit 100 but coverage 20 (below 30, so fit is not displayed), and it is not CMS-complete, so it sorts after every CMS-complete account instead of topping the list on thin evidence. Dispositions (`research_required` below coverage 70) separately gate "priority" on coverage, so coverage affects the label without altering the fit number.

**Weights.** Six integers, each 0-100, sum 100, admin-only edit. `scoreOrganization(input, policy)` receives the active policy; `POLICY_VERSION` constant becomes the seed default. Weight changes create a new `workspacePolicies` row (v+1, new key), retire the old row, and audit.

### 2.10 Canonical signal registry and administrative hiring

`domain/signals/registry.ts` replaces the separate `SIGNAL_TYPES` and `topic` notions: one entry per signal: `{ id, label, dimension, maxStatus, strongWhen, windowDays, requires: "direct" | "direct_or_participant" }`; `FINDING_TOPICS` is derived from `dimension`; `topic = "context"` means no dimension.

| Signal | Dimension | Max | Strong when | Window |
|---|---|---|---|---|
| quality_performance_pressure | need | strong | direct, own measure shortfall documented | 12 mo |
| workforce_or_capacity | need | moderate | n/a | 12 mo |
| **administrative_hiring** (new) | need | moderate | never (possible operational need only) | 60 days, posting still open |
| technology_initiative | readiness | strong | direct, ACO states an EHR/analytics implementation | 12 mo |
| funding_or_investment | financial | strong | direct, investment plan or award | 12 mo |
| leadership_change | timing | strong | direct, executive/operational/clinical leader of the ACO, <=6 mo | 6 mo |
| new_initiative / risk_or_contract_change / expansion_or_merger | timing | moderate | n/a | 12 mo |
| other | context | none | n/a | n/a |

**Administrative hiring eligibility (all required):** posting on the ACO's own careers page or official job board (`first_party`/`official`), dated <=60 days and open, title matches an administrative-function list (care coordinator, referral or prior-authorization specialist, quality analyst, patient outreach, medical records or coding, practice or program manager). Excluded: physicians, nurses, executive hires (those are `leadership_change`), reposts without a date. Copy states "possible operational need", never "understaffed" or "inefficient". Parent-system postings stay context unless attribution is `direct`/`participant`. Existing validation, attribution and verification code is unchanged; only the mapping layer changes. Stored research runs are re-evaluated at read time, not rewritten (matches the existing v1 -> v2 approach).

### 2.11 Independent account notes

`notes.add/update/remove` (admin/analyst; update/remove by author or admin). Plain text <=2,000 characters, rendered as text (no HTML). Notes never feed scoring, eligibility or edges. Create/update/delete write an `auditEvents` row with the note id only (not the body). Hard delete is allowed.

### 2.12 Authorization, retention, suppression, deletion

| Action | Roles | Enforcement |
|---|---|---|
| View people, paths, notes | admin, analyst, reviewer | `requireMember` |
| Start/batch discovery, add edges, add notes | admin, analyst | `requireMember(["admin","analyst"])` |
| Confirm/reject affiliation, reviewer-confirm a claim | admin, reviewer | server-side |
| Suppress, delete professional, set provider budget, edit policy weights | admin | server-side; budget also operator-only (`internalMutation`) |

- **Stored from the provider:** name, title, employer string, profile URL (string only), source URLs, excerpts, confidence (display), job id, credits. **Not stored:** raw payloads, summaries, skills, education, any contact-like key. No email, phone or address anywhere; `scripts/secrets.ts` and a new unit test assert contact patterns are stripped.
- **Provenance and purge:** every provider-sourced row has `origin = "provider"` so a single admin action can purge all provider data if terms require. Freshness is 30 days (cache); unverified provider candidates older than 180 days are flagged for purge (the purge job itself is a stretch item).
- **Suppression:** `suppress(professional)` sets `suppressedAt`, writes SHA-256 hashes of profile key and name+employer into `suppressions`, and hides the person from all reads. Re-discovery skips suppressed keys.
- **Deletion:** admin `deleteProfessional` hard-deletes the person, affiliations, claims and edges, keeps only the suppression hash, and audits the id (no name).
- **[DEPENDENCY] Provider terms (unresolved):** the ToS permits internal business use, forbids bulk database building and standalone/bulk redistribution, requires flow-down restrictions when sharing Data with your own customers, and requires deleting suppressed data within 30 days of notice. Open questions: provider retention periods (privacy policy unreadable), whether Beacon staff using the tool count as "your own customers", and LinkedIn-derived data terms. Mitigation in this plan: provider rows are tagged and purgeable, real provider data is not committed or placed in fixtures/preview, the preview and e2e use synthetic data only.

### 2.13 Safe shortlist reconciliation and migration

`accountStates` becomes the only authority for membership (`state ∈ {saved, escalated}`). Steps, each independently shippable and reversible, **no table deletion in this plan**:
1. **Dry-run report** (internal query): rows in `shortlist` with no `accountStates` row (legacy-only), `accountStates` saved/escalated with no `shortlist` row, and `shortlist` rows whose state is new/dismissed. Run against the local deployment and the preview fixture; record counts.
2. **Backfill** (internal mutation, idempotent, batches of 100): for legacy-only rows insert `accountReviews` (decision `saved`, note "migrated from legacy shortlist", actor `migration`) and `accountStates`. Re-running creates nothing new.
3. **Switch reads** to `accountStates` by state index (`by_workspace_state`), then **stop writing** `shortlist` in `applyDecision`. Keep the fallback read one more release.
4. **Drop the table** only after one clean verification cycle: explicitly deferred past the walkthrough.

Consumers to update in step 3 (found by search): `convex/{discovery,organizations,workspaceViews,lib/review}.ts`, `app/_components/{DirectoryView,DiscoveryView,HubViews,LiveOrgView,OrgDetailView,OrgHeaderActions,OverviewPage,Shell}.tsx`, `app/_lib/{devPreview,view}.ts`, overview and shortlist pages. Tests: `tests/discovery.test.ts`, `convex/discovery.test.ts`, `convex/workspaceViews.test.ts`.

---

## 3. UI mapping

Principle: preserve layout, tokens and hierarchy; swap content inside existing components; add only what has real backend data. Baseline screenshots (1440x900, fixture preview, reduced motion): `docs/screenshots/v2-baseline/`.

| # | Screen / component (file) | Current content | Action | Proposed content and authoritative source | Visual impact |
|---|---|---|---|---|---|
| 1 | Sidebar (`Shell.tsx`) | Overview, Accounts, Shortlist, Research, Outreach, Data sources, Agent activity | Retain; relabel | "Research" -> "Signals" (label only; route `/research` kept); no link removed | none |
| 2 | Account header and tabs (`OrgDetailView.tsx`, `StageNav.tsx`) | tabs Overview, Research, Opportunities, Outreach + Activity | Extend | Insert **People & Introductions** after Signals; `TabKey` gains `people`; "Research" tab label -> "Signals" (param `tab=research` unchanged) | one more numbered step in the tab strip |
| 3 | Account Overview stat cards | beneficiaries, savings, VBC | Retain | `QualSummary` | none |
| 4 | Qualification summary ring, coverage, status | Observed fit, coverage, disposition | Retain | shared `scoreOrganization(input, activePolicy)`; copy "evidence coverage", not "weighted policy coverage" | none |
| 5 | Qualification by dimension bars (`QualificationPanel.tsx`) | "50/100", "75/100" bars | Repurpose | status chip (Strong/Moderate/Not met/Unknown) beside the same bar; source: dimension status | same bar, chip replaces numeric label |
| 6 | Remaining evidence gaps | Need/Readiness/Timing unestablished | Retain | derived from Unknown dimensions | none |
| 7 | Strategic opportunity card (incl. "Recommended next step") | static "Review the draft..." text | Repurpose | next action derived from state: "Find decision-makers" / "Verify N candidates" / "Add a connection"; otherwise the existing text. Source: leadership runs, affiliations, edges | none |
| 8 | **Account notes** (new compact section in Overview, `AccountNotes.tsx`) | none | Extend | latest 3 notes, add and edit inline; `accountNotes` | small card in the left column under gaps |
| 9 | Signals tab (`ResearchPanel.tsx`) | KPI strip, Evidence table (Finding, Source, Attribution, Dimension, Eligibility), Qualification impact | Retain | "Dimension" column from the signal registry; impact card shows status chips; `administrative_hiring` rows appear with "possible operational need" copy | none |
| 10 | **People & Introductions** (new tab, `PeopleTab.tsx`) | none | Extend; **needs approval** | see 3.1 | new layout |
| 11 | Opportunities tab | workflow hypotheses | Retain | unchanged | none |
| 12 | Outreach tab, Outreach hub | drafts, approvals, briefs | Retain | unchanged (investment deferred) | none |
| 13 | Overview hub KPI cards (`OverviewPage.tsx`) | Prospects, Researched, Shortlisted, Drafted, Approved | Repurpose two | keep first three; "Drafted"/"Approved" -> "With verified leaders" and "With intro paths" (counts from `affiliations`/paths; empty = 0) | none |
| 14 | Needs attention list | outreach drafts, shortlist, allowance | Repurpose | "N shortlisted accounts without decision-makers", "N candidates awaiting review" | none |
| 15 | Research budget card | AI spend and runs | Extend | second line: provider credits (`providerBudgets`) | one text line |
| 16 | Top opportunities, Recently researched, Recent activity | as shown | Retain | activity feed includes leadership runs | none |
| 17 | Accounts › Discovery strategy card (`DiscoveryView.tsx`, `strategy.ts`) | "Established ACOs with 15,000+ ... earned savings and differentiated VBC" | Repurpose | default filters removed (zero and negative savings included); user-controlled states, track, scale remain; the sentence is generated from criteria so it updates itself | none |
| 18 | Shortlist hub (`HubViews.tsx`) | rows with fit and disposition | Extend | two inline chips per row: decision-makers (verified count or "Not searched") and best introduction path; header action **Find decision-makers** for selected accounts (<=10, shows budget impact). Source: `accountStates` plus people queries | chips in existing row layout |
| 19 | Agent activity (`ActivityPanel.tsx`) | research runs | Extend | leadership runs appear in the same list | none |
| 20 | Dev preview (`devPreview.ts`, preview routes) | recorded research | Extend | adds synthetic people and network fixture, labelled; same components | none |

### 3.1 People & Introductions layout (new; accepted as specified per D42, deviations need approval)

```
[ Notice: "Synthetic network preview. Not Beacon's real network." ]   (shown only when any edge/person origin is synthetic)
[ KPI strip: Verified leaders N | Stakeholders M | Candidates K | Provider credits left ]   (reuses Research KPI cards)
Decision-makers (table, reuses Evidence-table styling)
 Person | Role and employer | Eligibility chip | Evidence (source links, verification chips) | Best introduction | actions
   row expand: claims list with excerpts; Confirm / Reject / Suppress (role gated)
Introduction paths (cards per target, ranked)
 [BM-1] --strong--> [X-1] --strong--> [Target]    chips: Direct/Via 1 intermediary/Potential, freshness, source badge (Manual/Synthetic)
 "Potential" cards use a dashed connector and the label "documented association, not a relationship"
Actions: [Find decision-makers] [Add connection] (dialog: from, to, strength, basis, evidence URL, note)
Empty states: "No decision-makers yet. Run Find decision-makers." / "No introduction paths. Add a connection or load the synthetic example."
```
It reuses `kit.tsx` cards, `Notice`, chips and the Evidence-table component; new pieces are the path chain, the expand-row evidence view and the connection dialog. Mobile: table collapses to stacked cards using the existing responsive pattern.

---

## 4. Milestones (reconciled with the available time)

**Time reality.** Build time is Fri 12/18 (today) and Sat 12/19 until the 20:00 freeze. The P0 slices below total about 21 focused hours plus about 25% for verification, which is more than two days can safely hold at full polish. The plan therefore ranks every slice as **Must** (needed for the end-to-end workflow) or **Should** (cut first), orders slices so the real Sixtyfour integration lands first, and defines a cut line (D43). Sunday is not used for building.

**Critical path:** M2.1 -> M2.2 (real Sixtyfour pipeline) -> M2.3 (People tab on real data) -> M3.1 (network logic) -> M3.2 (introductions UI) -> M5. P1 work (M4) starts only after M3.2 is green and never delays P0.

Common verification (every milestone): `bun run typecheck`, `bun run lint`, `bun run test`; targeted `bunx vitest run <files>`; e2e `bun run e2e -- <spec>` (with `PW_CHANNEL=msedge` on Windows). Full `bun run gate` at M5. Coverage means unit (domain), integration (`convex-test`) and E2E (fixture preview). Effort is focused hours.

### Day plan
- **Fri 12/18:** M2.1 (morning), M2.2 (afternoon and evening; live validation on A1001, A1033, A4604 as soon as blocker B1 is cleared, otherwise fixture provider first and live on Saturday morning).
- **Sat 12/19:** M2.3 (09:00-13:00), M3.1 (13:00-16:00), M3.2 (16:00-20:00). **Code freeze 20:00.** If ahead of schedule: M4.1 notes, then M4.2a ranking and reachable dispositions (domain and tests only).
- **Cut line:** if M3.2 is not green by Sat 17:00, ship the minimal connection form and the ranked path list, and skip polish (confirm/end edge, merge UI, extra empty states). If M2.2 live validation slips past Sat 10:00, M2.3 proceeds on fixture-provider data and live validation is done before freeze.
- **Sun 12/20:** M5 (morning), M6 (afternoon). Defect fixes only.
- **Mon 12/21 morning:** rehearsal, no changes.

### M2.1 Foundations: schema, pure domain, security helpers (Fri morning, ~3.5-4 h) [Must]
**Objective and value:** a typed, tested data model and deterministic identity, eligibility and sanitization logic, so every later slice is built on verified rules. No Convex functions, UI or provider calls.

**Exact scope.**
- **Create** `convex/lib/peopleValidators.ts` (validators in 2.2).
- **Create** `domain/people/types.ts`, `normalize.ts` (name normalization, `profileKey` canonicalization), `identity.ts` (resolution rules with name-compatibility conflict, injected hash function for suppression keys), `roles.ts` (title to role category, Beacon-relevant function registry), `sources.ts` (source-kind classification, `isFetchable`, LinkedIn never fetchable), `eligibility.ts` (classes and the six no-promotion invariants), `sanitize.ts` (`stripContactPatterns`, `sanitizeProviderLead` key allow-list, HTTPS-only URLs, length caps).
- **Create** `domain/network/types.ts` and `validate.ts` (edge invariants from 2.2: strength and associationType rules, `strong` evidence requirement, synthetic/manual endpoint rule, association types).
- **Create** `fixtures/people/synthetic-v2.json`: clearly labelled synthetic professionals, affiliations, claims and edges for a synthetic ACO; no real names, no contact data.
- **Create tests** `tests/people-normalize.test.ts`, `people-identity.test.ts`, `people-roles.test.ts`, `people-sources.test.ts`, `people-eligibility.test.ts`, `people-sanitize.test.ts`, `network-validate.test.ts`, `people-fixture.test.ts`, `convex/peopleSchema.test.ts`.
- **Modify** `convex/schema.ts` additively: `externalOrganizations`, `professionals`, `affiliations`, `evidenceClaims`, `leadershipRuns`, `providerBudgets`, `suppressions`, `networkEdges`. (`accountNotes` and `workspacePolicies` are added in M4 when needed.)
- **Not in M2.1:** Convex queries or mutations, UI, Sixtyfour calls, qualification or ranking changes, deployment, dependencies.

**Acceptance criteria.**
1. `bun run typecheck` and `bun run lint` pass; `bun run test` shows all pre-existing tests still passing (exact counts reported before and after).
2. `convex/peopleSchema.test.ts`: the schema registers in `convex-test`; each new table accepts a valid document and rejects invalid enums and missing required fields.
3. Normalization: honorifics and credentials stripped; `profileKey` handles uppercase, query strings, trailing slashes, country subdomains, and returns null for non-profile URLs.
4. Identity: exact key with compatible names merges; exact key with incompatible names produces a conflict, not a merge; name-only match across organizations never merges; same name with the same target ACO merges; suppression keys are checked before any insert.
5. Roles: Medical Director is clinical; ACO Executive and President are executive; Director of Performance and Analytics and Population Health are operational; Compliance Officer and Executive Assistant are `other`.
6. Sources: same registrable domain as the reporting URL is first-party; `.gov` is official; LinkedIn is `provider` and not fetchable; others are third-party.
7. Eligibility: a truth-table test for every class, plus one test per no-promotion invariant (provider label cannot promote; confirmation needs a URL; 12-month demotion; candidates excluded from counts and paths; conflicted identities excluded; paths cannot change eligibility is asserted at the type level and by test).
8. Sanitization: emails, phone numbers and contact-like keys are removed or rejected; non-HTTPS URLs rejected; over-length values truncated or rejected as specified; the synthetic fixture passes validators and a contact-pattern scan.
9. Edge validation: `strong` without evidence rejected; `association` without URL or type rejected; weak association types unrepresentable; synthetic edge with a non-synthetic endpoint rejected; manual edge with a synthetic endpoint rejected.
10. `tests/domain-independence.test.ts` passes (no Convex, UI or provider imports in `domain/`).
11. `git diff` touches no application UI, no `package.json`, no `bun.lock`; `git status` lists only the files above; no network call was made.

**Verify:** `bunx vitest run tests/people-*.test.ts tests/network-validate.test.ts convex/peopleSchema.test.ts`, then `bun run typecheck && bun run lint && bun run test`.
**Risks:** Convex union validators typing (moderate); name-compatibility heuristics (covered by tests). **Completion report:** per the template in section 5.

### M2.2 Real Sixtyfour discovery pipeline (Fri afternoon and evening, ~7 h) [Must]
**Objective and value:** user-initiated individual and batch decision-maker discovery with first-party verification inside a hard budget. This is the intended integration; the fixture provider is only the test double.
**Depends on:** M2.1; 30-minute concurrency spike at the start (D38); blocker B1 for live validation.
- **Create:** `domain/people/{provider,verify}.ts`; `convex/lib/{sixtyfour,providerBudget}.ts`; `convex/{leadership,leadershipActions,leadershipWorkflow}.ts`; `convex/people.ts` (read queries used by M2.3); tests `convex/leadership.test.ts`, `tests/people-verify.test.ts`. **Modify:** `convex/convex.config.ts` (named workflow instance).
- **Sequence:** budget mutations -> fixture-provider path end to end (start, freshness, reserve, workflow, upsert, settle) -> first-party fetch and verification -> failure matrix -> Sixtyfour adapter behind `limitTenths > 0` -> idempotent batch of up to 10 -> live validation.
- **Must:** everything in 2.6-2.7 except People Search. **Should:** "Check again" poll for timed-out jobs.
- **Backend enforcement (acceptance, every write path: discovery upsert, reviewer confirm/reject, suppress, add/confirm edge, synthetic load):** each mutation (a) resolves the workspace from the authenticated membership and loads every referenced row by id, rejecting cross-workspace ids as `NOT_FOUND`; (b) checks the caller's role server-side; (c) checks suppression keys before any insert; (d) passes provider text through `sanitizeProviderLead` and never persists unsanitized fields; (e) enforces `originAllowedForTarget` so synthetic people attach only to synthetic ACOs and real people never do; (f) derives eligibility via `classifyEligibility` rather than accepting a client or provider value; (g) keeps an identity conflict unresolved until a reviewer action. Each rule has a `convex-test` case that calls the public function as the wrong workspace or role.
- **Acceptance:** retried click returns the same run; `skipped_fresh` within 30 days; budget exhausted gives `skipped_budget` with no network call; 401/402 halt the batch; 422 fails without retry; timeout leaves `partial` with the job id; a charge above 0.3 credits stops the batch; raw payload never persisted; contact-like keys rejected; concurrency never exceeds 2 (fixture provider test); no live call when the limit is 0; `LinkedIn` never fetched.
- **Live validation (budget D41):** A1001, then A1033, then A4604, one run each, expected 0.9 credits, abort on any anomaly; results stay in the local deployment and are not committed.
- **Verify:** `bunx vitest run convex/leadership.test.ts tests/people-verify.test.ts` plus common commands.
- **Risks:** named-component concurrency (spike with fallback), PDF sources (reviewer confirmation, D39), provider terms (blocker B3).

**M2.2 as implemented (code is authoritative; deviations from the sections above):**
- Concurrency: a dedicated Workflow component instance `leadershipWorkflow` (own workpool, `maxParallelism: 2`) was added after a test-based spike: with two workspaces each running a batch of two, the observed maximum of simultaneous provider-side steps was 2 on the dedicated instance and 4 when the cap was raised (negative control). Justification: per-workspace admission alone cannot bound the provider across workspaces, and the shared instance also runs imports and research. No new engine, journal or lease table. Batches still run in waves of two so a halting failure stops the remainder.
- No automatic paid retries: the paid step has `retry: false` and the adapter never re-sends. **Billing is never assumed free.** The provider documentation does not state whether a refused call (401, 402, 422, 429) is billed, so every non-success response, network failure, poll timeout, accepted job without a charge and malformed success is `billing: unknown` and is charged at the 0.5-credit reservation. Only a call that was never made (no key configured) costs nothing. A reported `charge_credits` is booked exactly as reported, including when it exceeds the reservation (the ledger's spent total may then exceed the limit, reserved never goes negative, the batch halts, and later admission sees the true spend). Residual risk: the documentation says `charge_credits` is the net captured at retrieval, may change after the job finishes, and can be null; a later change is not detected. Reconciling against the free `GET /v1/balance` is a follow-up. The `Idempotency-Key` is sent (`<batchKey>:<organizationId>`) but a free retry is not assumed.
- **Partial-job recovery is deferred.** A job that is still running when polling stops is recorded as `partial` with its `providerJobId`; no later poll fetches the result. User-visible limitation: the account shows "result not retrieved" and the run is charged conservatively at the 0.5-credit reservation. The only recovery in M2.2/M2.3 is an explicit refresh, which is a new request with a new reservation and idempotency key. A free "check again" poll of the saved job id is planned for a later milestone.
- Reviewer confirmation is not satisfied by a URL plus an attestation: `confirmClaim` needs a reviewer or admin, an https URL, a written rationale of at least 20 characters (stored as the claim excerpt with contact patterns stripped), and an ACO-role attestation (`asResponsibility`) is accepted only for a first-party or official source. A confirmed LinkedIn claim remains provider-sourced and cannot establish leadership.
- The fixture provider answers only for synthetic `SYN-*` ACOs; real ACOs always use Sixtyfour and are `skipped_budget` (`live_disabled`) until an operator sets a limit with the internal `leadership:setBudgetLimit`.
- Provider relationship text and job-level confidence are not stored. A first-party page yields `responsibility` only when the person, title and ACO appear together; otherwise `role`. PDFs are `unsupported_format` and need `confirmClaim` (reviewer or admin; `asResponsibility` is an explicit attestation).
- Suppression also blocks re-creation of an already suppressed person with no profile key or employer (matched by name and target ACO).
- Not built here: `Check again` for partial jobs, People Search, UI. Live validation has not been run.

### M2.3 People tab on real data (Sat 09:00-13:00, ~4 h) [Must]
**Objective and value:** the People view with evidence and reviewer actions on the discovered data.
- **Create:** `app/_components/PeopleTab.tsx`, `e2e/people.spec.ts`. **Modify:** `StageNav.tsx`, `OrgDetailView.tsx`, `LiveOrgView.tsx`, `HubViews.tsx` (Find decision-makers, batch), `OverviewPage.tsx` (counts and next action), `app/_lib/devPreview.ts` and the preview prospect page (synthetic fixture), `docs/DECISIONS.md` if decisions change.
- **Must:** table with eligibility chips and evidence (source links, verification chips), Find decision-makers (individual and shortlist batch with budget shown), confirm, reject, suppress. **Should:** admin delete, duplicate hint.
- **Acceptance:** viewers see only their workspace; reviewers cannot start discovery; suppress hides a person from every query; real discovered data shows verified, candidate and excluded states correctly; preview shows the synthetic banner; e2e passes; screenshots compared against `docs/screenshots/v2-baseline`.
- **Verify:** `bunx vitest run convex/people.test.ts`, `bun run e2e -- e2e/people.spec.ts`.

**Unresolved verification risk: ingestion test timeout.** `convex/ingestion.test.ts` has timed out at the 120 s limit twice in full `bun run test` runs, on different tests each time ("does not leak excluded values..." once, "an interrupted import ... leaves the previous snapshot active" once), and passed 25 of 25 when the file was rerun alone. Those full runs took 805 s once and about 2 h of reported wall time once, against 306 s for a clean run. The cause is unknown: contention or machine suspension is a hypothesis, not a finding, and a defect in the test or in ingestion under load has not been ruled out. Nothing in M2.2 or M2.3 touches ingestion. No timeout or test was changed. Before the final gate (M5) run the file repeatedly in isolation and under load, and record the result.


**M2.3 as implemented (visually approved 2026-12-18; at narrow widths, 860px and below, people render as stacked cards, and the table is unchanged above that).** `People & Introductions` is a fifth tab after Research (`tab=people`; the Research tab label and the Next-button flow are unchanged). `PeopleTab` is one presentational component fed a typed `PeopleViewData`: live data comes from `leadership.listPeople/listRuns/budgetStatus` (`PeopleLive`), the fixture preview from `peoplePreview.ts`, which derives eligibility with the same `classifyEligibility`. Preview variants (`?people=full|empty|running|failed|partial|off`) exist for review only and are labelled synthetic. The shortlist hub gains an optional checkbox column and a bounded `Find decision-makers (N)` control (max 10, confirm step shows the reservation, `refresh` opt-in). `startDiscovery` now also returns each run's `errorCode`. Not built: network traversal, introduction ranking, `Check again`, the Overview and Accounts mapping rows (13-16, 18 chips). Suppress confirms in the existing `Drawer`. A reviewer's rationale is stored in `evidenceClaims.reviewerRationale` and shown as "Reviewer's note (not source text)"; it never enters `excerpt`, and pointing a claim at a different URL clears the old excerpt. After an unretrieved (`partial`) search the control reads "Search again (new paid request)" and the confirm text states that the earlier request is not resumed or refunded. Screenshots: `docs/screenshots/v2-m23/` (existing screens differ from `v2-baseline/` only in the tab strip, where Opportunities and Outreach renumber to 4 and 5). Live-workspace rendering of the tab is covered by typecheck only; it has not been exercised against a deployed Convex backend.

### M3.1 Network model, traversal and ranking (Sat 13:00-16:00, ~3 h) [Must]
**Objective and value:** the core introduction logic, shared by manual, synthetic and future Valley data.
- **Create:** `domain/network/{provider,paths,rank}.ts`; `convex/network.ts` (`addEdge`, `confirmEdge`, `endEdge`, `listPathsForOrganization`, `loadSynthetic` restricted to the synthetic fixture); `tests/network-{paths,rank}.test.ts`; `convex/network.test.ts`.
- **Backend enforcement (acceptance):** `addEdge` and `confirmEdge` run `validateEdge` with endpoint facts loaded server-side (workspace, origin, suppression), require admin or reviewer for `strong`, and reject synthetic-to-real edges; `listPathsForOrganization` derives targets from `classifyEligibility` at read time (so stale, conflicted, suppressed or candidate people never appear) and ignores client-supplied eligibility; every case is tested through the public functions as an unauthorized caller.
- **Acceptance:** the four-path worked example in 2.8 produces the stated order; weak associations rejected; truncation flag set when caps are hit; deterministic over 100 shuffled inputs; Valley returns `not_configured`; no path to a candidate, conflicted or suppressed target.
- **Verify:** `bunx vitest run tests/network-*.test.ts convex/network.test.ts`.

**Prepared scope (D45, D46 approved 2026-12-18; implementation waits for visual approval of M2.3).**
- **D45 edge identity:** `pairKey` becomes `edgeKey(kind, a, b)` (kind plus the sorted pair) in `domain/network/validate.ts`; `networkEdges.pairKey` and its `by_workspace_pair` index keep their names and store the new key, so no table or index is added. `addEdge` rejects a second active edge with the same key (`edge_exists`). `domain/network/paths.ts` builds relationship adjacency and association adjacency separately, and drops an association whose pair also has a supported active relationship (relationship wins, never double counted). Affected tests: `tests/network-validate.test.ts`, `convex/peopleSchema.test.ts`.
- **D46 Beacon members:** `network.addBeaconMember` (admin only, cap 50) normalizes through `canonicalProfileKey`, `resolveIdentity` and the suppression-key check from `convex/leadership.ts` (extract the shared persistence helper only if the duplication is real), sets `kind = beacon_member`, and refuses a suppressed person, an unresolved profile-key conflict and any synthetic or real mix. It stores no Clerk identity. Beacon members are excluded from `listPeople`.
- **Paths:** direct, one intermediary (external intermediary only) and a separate potential class for documented associations; targets only `verified_leadership` or `relevant_stakeholder` computed at read time; traversal over the `by_workspace_a/b` indexes with caps 500 edges per member, 200 per target, 20 targets per ACO and a `truncated` flag; no recursion, no graph store, no model-generated score.
- **Ranking:** relationship before potential, weakest-link strength, fewer intermediaries, target relevance, freshness (18-month stale flag), then `pathKey`; every path carries its edges' provider, basis, evidence URL and `lastConfirmedAt`, and synthetic paths are labelled.
- **Valley:** `valley` returns `not_configured`; a future adapter writes the same `networkEdges` rows through `addEdge` validation.
- **Acceptance additions:** `A-B` and `B-A` produce one edge; relationship and association for one pair coexist; a pair with both yields only the relationship path; `addBeaconMember` is refused for non-admins, suppressed people, conflicts and synthetic or real mixes, and works for a person with no Clerk account; the four-path example, determinism over 100 shuffles and truncation flag are unchanged from above.

**M3.1 as implemented.** `domain/network/{paths,provider,synthetic}.ts` (pure derivation, lexicographic ranking, `valleyProvider` = `not_configured`, the labelled scenario), `convex/network.ts` (`addBeaconMember`, `addEdge`, `confirmEdge`, `endEdge`, `replaceEdge`, `loadSynthetic`, `listPathsForOrganization`), `convex/lib/peopleRead.ts` (the eligibility function and the suppression check, now shared with `leadership.ts`). Schema: `networkEdges.pairKey` is renamed `edgeKey` and its index `by_workspace_edge` (D45; nothing was deployed). Decisions made while implementing, none changing approved scope:
- `edgeKey` is `kind:` plus the sorted pair; one *active* row per key, ended rows stay as history, so a replacement leaves the old row ended. Per-member and per-target caps count raw rows, ended ones included, so heavy history can raise `truncated` earlier than the live edge count suggests.
- `replaceEdge` is a single mutation (end old, write new); validation failures throw and the whole transaction rolls back, which the tests assert. Only relationships, only manual edges, and a `strong` replacement needs admin or reviewer.
- `addEdge` is admin, analyst or reviewer; `strong` needs admin or reviewer and records them as confirmer. The provider is not an argument, so synthetic and Valley edges cannot be created by manual entry. `lastConfirmedAt` is set when a user writes an edge and advances afterwards only through `confirmEdge` (reviewer or admin).
- `addBeaconMember` is origin `manual` only. It refuses a suppressed person (by hashed key, or a suppressed person with the same key or name), a profile key held by a differently named person, a person who is already a prospect (no silent reclassification), a duplicate member, and a 51st member. `leadership.ts` now drops a discovered lead that matches a Beacon member by profile key, so a member can never become a prospect or a target.
- Reading: targets come from the shared eligibility function, capped at 20; members at 50; traversal reads each member's and each target's edges through `by_workspace_a/b` (500 and 200 rows) and never recurses. Wrong data class (synthetic against real), suppressed, identity-conflicted and unsupported edges are excluded. A potential path ranks by its member-to-intermediary strength within its class (the plan says n/a); it always ranks after relationship paths.
- Known limitation: truncation is reported (`truncated`, `truncatedReasons`) and consumers must show it; a truncated result is a partial search, never a complete one. Historical (ended) edges count toward the caps, so a pair with long replacement history consumes cap room.
- A `strong` relationship stored without a reviewer or evidence (data drift) is treated as unsupported on read and ignored, so an association for that pair can then appear as a potential path.
- `loadSynthetic` is admin only, refuses real ACOs, is idempotent, and re-stamps dates relative to load time; a reload never advances a confirmation. `tests/network-synthetic.test.ts` keeps the TypeScript scenario in agreement with `fixtures/people/synthetic-v2.json`.
- Not built: any UI (M3.2), listing members, ending or editing members, Valley, per-edge confirmation history.

**M3.2 as implemented (uncommitted at the time of writing).** The Introductions section sits below Decision-makers in the existing People & Introductions tab (`IntroductionsSection.tsx`, `IntroductionsSection.module.css`; typed contract and wording in `app/_lib/introsView.ts`; fixture data in `introsPreview.ts`). The signed-in workspace and the preview render the same component from the same domain functions (`derivePaths`, `presentPaths`, `countPaths`); counts, order, class and staleness come from them, the UI only describes them. Backend additions: `network.addIntermediary` (admin, analyst or reviewer; reuses a known external person, refuses members, suppressed people and conflicts), `network.listNetworkPeople` (members and known people of the ACO's data class, with `truncated`), and `listPathsForOrganization` now also returns `counts`, `memberCount`, `eligibleTargetCount`, `valley`, target titles and edge ids. `addBeaconMember` and `addIntermediary` share one screening helper.
- States: empty network, no verified decision-makers, no path (worded as not recorded, never as not connected), partial search (always shown above the paths when `truncated`), all-stale, and Valley not configured. Potential introductions are a separate dashed group stated to be associations, not relationships. Explanations are built from the path's own ties and never say anyone is willing or has been asked.
- Controls are drawers (existing `Drawer`): Beacon members (admin adds), Add intermediary, Add connection, per-tie Change strength / Confirm still current / End connection inside the evidence drawer. Strong is disabled below reviewer; the backend enforces every rule again. Synthetic ACOs show no editing controls (admins can load the scenario into an empty synthetic ACO); the preview shows forms with submit disabled.
- Preview variants (`?intros=`): `full`, `empty`, `nopaths`, `truncated`, `stale`, `realempty` (a real ACO with nothing recorded, so the editing forms can be reviewed without inventing people).
- Limits: the person pickers list at most 200 known people and say so when partial; the editing flows are exercised through the backend tests and the preview's form tests, not by clicking through a signed-in session (no Clerk session in tests). The full-suite ingestion timeout risk is unchanged and still unresolved.

### M3.3 Data lifecycle and deletion safeguard (added 2026-12-19, before live validation)
`convex/lifecycle.ts` `deleteProfessional`, `DeletePersonPanel.tsx` (existing `Drawer`), `name_target` suppression key (D47), shared `personSuppressionKeys` and `recordSuppressions` in `convex/lib/peopleRead.ts`. Procedure and limits: docs/DATA_LIFECYCLE.md. Tests: `convex/lifecycle.test.ts`. Not built: privacy dashboard, retention scheduler, lifting a suppression, an intermediary delete control.

### M3.4 Authenticated smoke-test remediation (added 2026-12-20, after local signed-in validation)
- **Found in the signed-in browser:** two identical unlinked intermediaries were accepted; add and save drawers closed with no confirmation; raw reason codes (`edge_exists: ...`) were shown; saved connections were reachable only through a path. The eight Next.js issue indicators were expected mutation rejections: Convex's browser client logs each rejected mutation with `console.error` in development. Each was caught and shown as a message; none was an unhandled error. They are not suppressed.
- **Messages:** `fail()` is unchanged (every consumer keeps `{code, message}`). `domain/network/messages.ts` maps each `validateEdge` code to plain words (a test reads `validate.ts` and requires every emitted code to have one) and strips a leading `reason:`; only the network actions in `PeopleLive.tsx` use it. Unknown messages pass through unchanged.
- **Same-name intermediaries:** `addIntermediary` no longer creates a lookalike. With no profile link that proves a difference, a same-name person (including a Beacon member) makes it return `similar_people` with candidates and write nothing. The caller reuses that person, or resubmits with a `descriptor` (2 to 80 characters, no contact details) confirming a different individual; an identical descriptor is refused. The check and insert share one transaction, so concurrent submissions cannot both create. Suppression and identity rules run first. Schema: optional `professionals.descriptor` (additive).
- **Labels:** `labelPeople` (name, descriptor, date added, id suffix) is the single labelling used by `listNetworkPeople` and `listConnections`.
- **`listConnections`:** reads the first 400 `networkEdges` rows of the workspace in `by_workspace_edge` order (no new index); ended and other-data-class rows use that allowance, so `truncated` reflects what was scanned (`connection_scan`), and `connection_display` marks more than 100 qualifying rows. Order: relationships first, then label, then edge key.
- **UI:** one Manage network drawer (People and Connections tabs) replaces the three buttons; persistent `role="status"` feedback after add, change, confirm, end and delete; copy explaining members, intermediaries, relationships and documented associations. Row actions are a plain Delete button; a contextual menu and visual polish are deferred to M4.2.
- **Not validated:** success feedback after a real submit and the same-name candidate flow in a signed-in browser (the preview disables submits); path cards and per-path evidence actions; decision-maker deletion; provider discovery; any cloud deployment (the Convex team is Disabled on Convex's side, an external blocker recorded in `docs/LIVE_VALIDATION_SETUP.md`).
- **Authenticated results and closure (2026-12-20):** the user's signed-in smoke test confirmed person creation, duplicate detection, identity reuse, distinct-person creation (with descriptor) and connection management. Cleanup verified by read-only query of the local deployment: professionals, networkEdges, affiliations, evidenceClaims and providerBudgets are 0; MVP data unchanged (511 organizations, 6 research runs, 2 memberships, 1 workspace); audit events 79 (10 `professional.deleted`) and suppression hashes 8 retained by approval. Open UI concerns (hierarchy, excessive copy, duplicated feedback, action alignment) are assigned to M4.2, not M3.4. Still never exercised signed in: path cards and per-path actions, decision-maker deletion, provider discovery, cloud deployment, real concurrent writes. **M3.4 closed.**

### M3.2 Introductions UI (Sat 16:00-20:00, ~4 h) [Must; polish is Should]
- **Create:** `app/_components/IntroPathCard.tsx`, `AddConnectionDialog.tsx`. **Modify:** `PeopleTab.tsx`, `app/_lib/view.ts`, `e2e/people.spec.ts`.
- **Acceptance:** ranked cards match `listPathsForOrganization`; potential paths are visibly distinct and labelled "documented association, not a relationship"; the manual form validates and changes the ranking immediately; source badges show Manual or Synthetic; the synthetic scenario runs in the preview only; the live app shows the real manual-entry flow and an honest empty state (blocker B2); post-change screenshots go to `docs/screenshots/v2-after/`.
- **Verify:** targeted e2e plus visual comparison.

### M4.1a Configurable qualification strategy: engine, schema, backend (as built 2026-12-20, D48)
- **Schema:** `qualificationStrategies` (immutable revisions, index `by_workspace_revision`; highest revision active; implicit revision 0); optional `strategyRevision` on `accountReviews`, `discoveryBatches` and `outreachDrafts`. No migration; older rows keep their legacy `policyVersion`.
- **Domain:** `domain/qualification/config.ts` (settings, validation, `policyKeyOf`, default key), `evidence.ts` (the only research-signal to dimension mapping, signals-v1), `policy.ts` and `score.ts` (statuses, 75/70/30 boundaries, one `compareQualification`). `financial` added to research topics and the prompt; facts carry derived `attribution`.
- **Backend:** `convex/qualificationStrategy.ts` (`active` for members, admin-only `save` and `reset` with `expectedRevision`, audit events), `convex/lib/strategy.ts` (`loadActiveStrategy`). Directory, detail, discovery, review, outreach context, overview, shortlist and outreach hub all score under the same strategy, loaded once per query.
- **Discovery:** default hard filters removed (strategy version `discovery-strategy-v2`); explicit scale filters compare assigned beneficiaries against fixed minimums so stored filters keep their meaning; ranking is the shared comparator.
- **Not in M4.1a:** the strategy editor and UI wording for disabled dimensions (M4.1b), preview and browser verification, documentation reconciliation (M5).
- **Verified:** typecheck, lint (171 baseline), secret scan, domain suite 373/373, backend suite 232/232.

### M4.1b Qualification strategy editor (as built 2026-12-20, D48)

Scope delivered: a compact editor inside the existing Acquisition strategy card on Accounts > Discovery (opened by Edit strategy), wired to `qualificationStrategy.active/save/reset`. It is rendered by `app/_components/QualificationStrategyEditor.tsx`, which validates with the same `validateSettings` the backend uses, so the client never accepts a distribution the server would refuse.

- Six predefined dimensions: enable toggle, integer percentage weight, one-line summary and an expandable "Scoring criteria" block (Strong 100, Moderate 50, Not met 0, Unknown excluded). Text lives in `domain/qualification/status.ts`.
- Active total is always shown. An invalid total or non-integer weight shows one message and disables Save; nothing is rounded or redistributed. Disabling keeps the configured weight (the panel says so) and re-enabling restores it.
- Unsaved-changes indicator, Save, Reset defaults (a new revision, never an edit of history). Saves send `expectedRevision`; a stale save, or a newer revision arriving over unsaved edits, shows "This strategy changed" with Load latest.
- Members see the editor read-only (inputs disabled, no Save or Reset); the backend still enforces admin-only.
- Shared labels: `statusLabel()` gives Disabled, Unknown, Not met, Moderate or Strong. The account Qualification panel, evidence-gap tiles, methodology table and the Research panel use it, so Disabled and Unknown never look alike and neither reads as zero.
- No scoring logic was added in the UI. Directory, account detail, shortlist, discovery and overview already read the active revision through one shared loader (M4.1a), so a saved strategy changes them together.
- The fixture preview hosts the editor with in-memory state (not applied to fixture scores). Signed-in behaviour is covered by the checklist below.

Verified source excerpts versus model-supplied classifications. A research finding carries two kinds of information. (1) Verified by code: the excerpt is found in the fetched source text, the source passed the allowlist, the date is parsed, attribution (direct or participant) is derived from the assessed subject, and eligibility rules apply. (2) Supplied by the model within a fixed vocabulary: the topic and the semantic signal label (for example `technology_initiative`). Code cannot prove that a label is the right reading of an excerpt. D48 therefore never lets a label alone produce Strong: Strong also needs direct attribution, a verified excerpt and, for timing and financial, a date within 12 months; evidence quantity never changes a status. Residual risk: a mislabelled but real excerpt can still yield Moderate or Strong; the excerpt stays visible next to the score so a reviewer can check it.

Authenticated smoke-test checklist (signed in as admin, then as a non-admin member):
1. Accounts > Discovery > Edit strategy: editor shows "Default weights", total 100/100, Save and Reset disabled.
2. Set Scale to 15: total 105, message shown, Save disabled. Set Scale 5 and Timing 15: Save enabled; save; header shows Revision 1.
3. Open an account and the directory: Observed fit and coverage reflect the new weights; the Methodology table shows the new weights. Note one account's fit before and after.
4. Disable Timing and raise another weight to keep 100; save. Timing reads "Disabled" (not Unknown) on the account page and Research panel; coverage excludes it. Re-enable: the earlier weight is still there.
5. Reset defaults: header shows Revision N (default weights), scores return to the original values, policy key equals the default key.
6. Reload: the revision persists. Open the page in a second tab, save in one, then save in the other: the second shows "This strategy changed".
7. As a member: editor is read-only with no Save or Reset; direct mutation attempts are refused (backend tests cover this).
8. Run discovery after a change: the new batch records the new revision; older batches keep theirs. Previously approved outreach drafts show as stale (expected, accepted).
9. Settings > audit activity lists qualification.strategy_saved and qualification.strategy_reset entries.

### M4.2 Dashboard and People & Introductions refinement (as built 2026-12-20)

No new schema, scoring or relationship semantics. One additive read query (`network.peopleOverview`).

Content-replacement map (surface: old content, new content, authoritative source, empty state):
- Dashboard KPIs: Drafted and Approved counts are replaced by Accounts with decision-makers and Accounts with supported paths, plus a second row of people and path counts (verified leaders, relevant stakeholders, supported paths, potential introductions). Source: `network.peopleOverview`, which reuses `eligibilityOf` and `derivePaths`. Accounts, people and paths are labelled as different units. Unavailable (fixture preview): a dash and a sentence, never a zero.
- Dashboard Needs attention: now leads with next steps for shortlisted accounts (research, find decision-makers, add network context, review candidates), then outreach drafts to review and budget restrictions. Source: the same query; each step names up to three accounts and opens the first.
- Dashboard budget: "Anthropic research usage" (US dollars, existing) and a separate "Sixtyfour discovery credits" card from `leadership.budgetStatus`. Not enabled reads as not enabled, not as a zero balance.
- People & Introductions tab: three labelled sections. Decision-makers (this account), Introduction paths (this account), Professional network (workspace-wide). The "Manage network" drawer is gone; members, intermediaries and connections are listed on the page. Drawers remain only for add person, add connection, end connection, delete and evidence.
- Feedback: one success message per mutation, shown once in the section where it happened (the inline copy in each connection was removed); errors stay inside the form.
- Row actions: secondary actions (reject, restore, suppress, delete; add connection, delete person) are in a per-row "More" menu; "Resolve duplicate" stays visible.
- Same-name selection: when a person with the same name exists, the add form is replaced by a focused choice (use existing, or confirm a different person with a descriptor) and focus moves to it.
- Empty states for decision-makers: provider not available, not searched yet, searching, no eligible decision-makers found, last search did not complete. Network and path empty states were already separate.

Demonstration entry point: `/dev-preview/demo` (preview builds only). A fictional organization (Example Synthetic ACO, SYN-0001) with a verified leader, candidates, direct, through-one-person and potential paths, and a populated network. Variants: `?people=full|empty|running|failed|partial|off`, `?intros=full|empty|nopaths|truncated|stale`, `?confirm=delete`. Real organization pages in the preview no longer show synthetic people; they show an empty state and link to the demo. All actions are disabled in the preview; signed-in behavior is covered by the checklist below.

Not done in M4.2 (deferred, no behavior removed): a people-discovery status column in the accounts table and shortlist (needs a per-row people read; proposed as a bounded batch read), and removal of duplicate Research and Outreach navigation entries (all remain; nothing was removed because no entry point was shown to be redundant without losing access).

Authenticated verification still needed: dashboard counts against real people and paths; next-step buckets with a real shortlist; credits card with a budget set; add person and add connection with success messages, the same-name choice, and member versus admin permissions; end connection, change strength and confirm from the network list; delete person from the network list and from the decision-makers menu.

### M4.3 Administrative hiring signals (as built 2026-12-20, D49)

Fits the existing registry, evidence schema and scoring architecture; no schema change.

- Registry and prompt: `administrative_hiring` added to `SIGNAL_TYPES` (`domain/research/types.ts`); the research prompt defines it (topic need, specific dated posting, role, employer, posting date, official careers page preferred, one finding per role, never workforce_or_capacity). Validation, attribution, verification, source provenance, budgets and cost limits are unchanged and shared.
- Mapping (`domain/qualification/evidence.ts`, signals-v2): Moderate need only for an eligible direct or participant fact with a relevant administrative role in its statement, a day-precise date within 60 calendar days of the run, and no expired or closed wording. Never Strong; never counted in timing, readiness or financial (a mislabelled topic maps to nothing); multiple or duplicate postings stay Moderate; no posting is Unknown. Existing Strong need evidence still wins and keeps its rationale. A disabled Need dimension stays Disabled.
- Versioning: SIGNAL_MAPPING_VERSION is signals-v2, so the default policy key is ca93605c4d60. Stored research and evidence history are not rewritten; old runs have no such signal and score as before. Existing approvals fall under the existing fingerprint check.
- UI: no new component. The finding appears in the Research panel with the signal label "Administrative hiring", its source and date; the Operational need dimension rationale reads "Administrative hiring ... a signal of operational activity, not confirmed workflow inefficiency, purchasing intent or financial capacity", and the strategy editor's criteria list the hiring rule.
- Residual: the role check is a deterministic keyword match on the verified statement, so an unusual title can be missed (context only) and a role named in passing could match; the posting date and employer rest on the model's reading of a verified excerpt, as with every other signal. No live research was run.
- Authenticated verification later: a real run against an ACO with a careers page, to see the finding, its date and the Need rationale in the Research panel and the account detail.

### M4.4 Manual account notes (as built 2026-12-20)

Additive schema only: one new table, `accountNotes` (workspaceId, organizationId, authorSubject, authorName, body, createdAt, updatedAt) with index `by_workspace_org_updated`. It does not reuse `accountReviews`, whose rows change review state. The local watcher applied it and regenerated types; existing data is unchanged.

- Backend (`convex/notes.ts`): `list` (any member), `add` (admin or analyst), `update` and `remove` (the author or an admin; analysts cannot change others' notes; reviewers and non-members are refused). Server-side rules: the organization must exist in the workspace, the text is trimmed, nonempty and at most 2,000 characters, email addresses and phone numbers are refused, and an account holds at most 100 notes. Reads are one indexed, bounded query ordered newest updated first (creation order breaks ties).
- Independence: no scoring, evidence, opportunity, introduction, research, outreach or fingerprint module imports or reads notes (a test scans the sources for this), and a test shows other tables are unchanged by note writes. Note text is never passed to a model prompt.
- Audit: `note.added`, `note.updated`, `note.deleted` with the note id and organization id only. Note text is never copied into audit events.
- Deletion and retention: deletion is a hard delete of the row; the audit event keeps no text. Notes are retained until deleted by the author or an admin and are not backed up separately by the app. Notes are unverified, user-entered context and must not hold personal contact details or patient information; the form says so and the server refuses contact patterns, but free text cannot be fully screened, so the guidance stays with users. Deleting a person or an account's research does not touch notes.
- UI: "Account notes" on the account Overview (right column, below Strategic opportunity), labelled "Manual context" with a line that notes never change scores, coverage, introductions or outreach. Add and edit use the existing drawer; edit and delete are in a per-note menu shown only when the backend says the caller can change the note; delete needs a confirmation that says the text is not kept; one success message per mutation; validation errors appear in the form. Empty state and a phone layout are covered.
- Preview: the fixture preview uses the same component with in-memory state, starting empty (nothing is invented for a real organization) and labelled "not saved".
- Authenticated verification still needed: add, edit and delete as admin and as analyst; an analyst cannot change another's note; a reviewer sees notes read-only; the author name shown comes from the sign-in profile (a missing name reads "Team member"); notes persist across reload.

### M4.5 Scoring freshness (as built 2026-12-20, D50)

Corrects the M4.3 and M2 freshness defect found in the M5.1 review: time-bound evidence was aged at the research run, so a posting stayed Moderate indefinitely. See D50 for the semantics.

- Domain: `asOf` (YYYY-MM-DD) is a required input to `scoreOrganization`, `qualify` and `classifyResearch`; `classifyResearch` also reports `aged` (met a criterion at the run, not at the evaluation date) for the rationale. Affected rules: administrative hiring (60 days), timing and financial recency (365 days). Need and readiness are unchanged.
- Backend: `currentEvaluationDate()` (`convex/lib/evaluation.ts`) feeds the directory, account detail, shortlist, discovery, dashboard overview and outreach through `scoreOrg`, `loadOrgContext` and `organizations.get`; `research.loadSubject` passes it too. The preview passes each recording's date.
- Versioning: SIGNAL_MAPPING_VERSION is signals-v3, so the default policy key is 8c24f6944e53 and approvals recorded under the old key go stale once.
- Recalculation: on every read, never on a schedule; an open page refreshes when its query re-runs. Convex does not re-run queries as time passes.
- Approvals: unchanged mechanism. The fingerprint holds the policy version, numerator, coverage and eligible-evidence key, so ageing that changes the score makes an approval stale on the next read; ageing that changes none of them (an aged posting under Strong need) does not.
- Tests: tests/evaluation-date.test.ts (boundaries, reproducibility, 12-month rules, historical evidence kept) and convex/freshness.test.ts (consumers agree on two dates; the stored finding survives; approval stale versus valid).
- Residuals: the monotonic test clock cannot move backwards, so past-date reproduction is proven in the domain tests; the 12-month window of other signals is unchanged for need and readiness by design; stored discovery items keep the score they recorded.

### M4 Supporting improvements (P1; only after M3.2 is green; otherwise deferred past the demo)
**Renumbered (D48, 2026-12-20):** M4.1 is now the configurable qualification strategy (M4.1a engine, schema and backend; M4.1b editor); account notes move to **M4.4**. Original order: **M4.1** notes (~2 h: `accountNotes` table, `convex/notes.ts`, `AccountNotes.tsx`, tests); **M4.2a** ranking comparator and reachable dispositions (~2 h, domain and tests only: `domain/qualification/{policy,score}.ts`, `domain/discovery/select.ts`, `tests/qualification.test.ts`; UI wording follows later). Deferred past the walkthrough: full v3 statuses and the workspace policy table (M4.2b), weights UI (M4.4), signal registry and hiring signals (M4.5), shortlist reconciliation step 3 (D44), content swaps 13-17 beyond the next-action card (M4.6). Their contracts stay in section 2 for post-demo work.

### M5 Verification and repository polish (Sun morning)
Full `bun run gate` with output recorded; targeted regression for research, outreach, discovery and approval staleness; end-to-end run (real discovery results -> People tab -> introduction path in the synthetic scenario and one manual real entry if blocker B2 is cleared); visual comparison `v2-baseline` vs `v2-after`; security and data-handling checklist (no contact patterns, no raw payloads, suppression and deletion, no key in logs, roles enforced, LinkedIn never fetched); reproducible synthetic demo script; documentation reconciled (section 5). **Acceptance:** gate green with actual output; every limitation documented; no unexplained skipped test.

### M6 Technical mastery (Sun afternoon)
Per-feature one-pager (problem, data flow, logic, limits); review of the material decisions (D33-D40); walkthrough and Q&A dry run. No code changes except defects found in M5.

## 5. Documentation reconciliation (no duplicated requirements; link instead)

| Document | Action | When |
|---|---|---|
| `CLAUDE.md` line 2 | updated (D32), hierarchy established, principles preserved | done 2026-12-18 |
| `docs/V2_SPEC.md` | stays the product authority; add "Status" line only | M5 |
| `docs/DECISIONS.md` | D32-D44 recorded 2026-12-18; add new entries from D45 | as approved |
| `docs/API_CONTRACTS.md` | replace `contacts.*` with `people.*`, `leadership.*`, `network.*`, `notes.*` | end of M2/M3 |
| `docs/THREAT_MODEL.md`, `docs/DATA_SOURCES.md` | provider data, suppression/deletion, synthetic labelling, Sixtyfour source and terms | end of M2.3 |
| `docs/QUALIFICATION_POLICY.md`, `docs/QUALIFICATION_METHODOLOGY.md` | v3 semantics and examples (doc-first for M4.2) | before M4.2 |
| `docs/SIGNAL_REGISTRY.md` | mirrors `domain/signals/registry.ts` | M4.5 |
| `docs/PRD.md` | pointer to V2 for people and introductions | M5 |
| `docs/ARCHITECTURE.md`, `docs/TECHNICAL_SPEC.md`, `README.md` | as-built people/network modules, what is real vs synthetic vs conditional (Valley), demo steps | M5 |
| This plan | becomes the design record; add a "as built" status per milestone; contracts live here until implemented, then ARCHITECTURE links to them | M5 |

### Completion report template (required after each implementation milestone)
1. Implemented behavior. 2. Files changed. 3. Material decisions and trade-offs. 4. Tests run: exact commands and actual results. 5. Deviations, blockers, unresolved risks. 6. Commit and working-tree status (commits only when you ask). 7. Recommended next action.

---

## 6. Resolved decisions and remaining blockers

### Resolved (recorded in `docs/DECISIONS.md`)
D32 authorization and documentation hierarchy; D33 data modes (real, manual, synthetic, Valley conditional); D34 qualification semantics and reachable dispositions; D35 ranking (coverage separate from fit); D36 identity, eligibility and no-promotion invariants; D37 introduction rules and ranking; D38 discovery operations and concurrency; D39 PDF sources without a new dependency; D40 provider data handling; D41 live budget of 10.0 credits; D42 UI approach; D43 schedule and cut line; D44 shortlist reconciliation order.

### Remaining blockers (none stops M2.1)
- **B1 (before live validation, Fri ~15:00):** owner sets `SIXTYFOUR_API_KEY` in the Convex deployment environment. Without it, M2.2 runs on the fixture provider and live validation moves to Saturday morning.
- **B2 (before M3.2 demo):** owner decides whether to supply real Beacon-member connections to enter manually. Without them the live app shows an honest empty introductions state and the introductions demo runs on the labelled synthetic scenario in the preview (D33).
- **B3 (does not block development):** provider terms and retention periods remain unresolved (privacy policy unreadable; whether Beacon staff count as "your own customers"; LinkedIn-derived data terms). No claim about long-term retention or redistribution is made until resolved.
- **B4:** Valley access and API capabilities unconfirmed; the adapter stays `not_configured`.
- **B5:** owner confirms the Convex deployment target for live runs and applies the schema (`bunx convex dev` or equivalent); I do not deploy.
- **B6:** first-implementation screenshots of the People & Introductions tab are reviewed against D42 before M3.2 polish.

## 7. Risks and deferrals

- **Schedule:** about 21 P0 hours plus verification across two build days. Mitigations: Must/Should ranking, the 17:00 cut line, the 20:00 freeze, parallel-safe slices (M3.1 is pure domain and can proceed while M2.3 UI is reviewed).
- **Deferred past the walkthrough (in cut order):** M4.6 content swaps beyond the next-action card, M4.5 hiring signals, M4.4 weights UI and policy table, M4.2b full v3 statuses, shortlist step 3 and table drop, duplicate merge UI, People Search fallback, purge job, outreach changes, Valley.
- **Never deferred:** authorization, suppression and deletion, idempotency, the budget cap, contact-data stripping, synthetic labelling, no-promotion invariants, Sunday verification.
- **External risks:** provider recall can be thin for small ACOs; first-party pages can be stale; PDF sources need reviewer confirmation.
- **Technical risks:** named workflow component concurrency (fallback defined); Convex transaction limits (mitigated by caps); preview and live drift (mitigated by shared components and one fixture).

## 8. Baseline screenshots

`docs/screenshots/v2-baseline/` (untracked, created with a Playwright script kept outside the repo; no application code modified; dev server stopped afterward): 01-overview, 02-accounts-discovery, 03-accounts-directory, 04-shortlist, 05-research-hub, 06-outreach-hub, 07-agent-activity, 10-A1033-overview, 11-A1033-research, 12-A1033-opportunities, 13-A1033-outreach, 14-A1033-activity, 15-A1001-overview, 16-A4604-overview, 20-A1033-overview-mobile, 21-shortlist-mobile.
