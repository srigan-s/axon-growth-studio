# Architecture (as built, through V2)

This describes what the code does today. Where the original planning documents differ, the code, schema and tests win. Decision numbers (A01 to D50) refer to [DECISIONS.md](DECISIONS.md).

## 1. Design principles, and why

| Principle | Why it exists |
|---|---|
| **Deterministic domain logic.** Scoring, eligibility and path ranking are pure functions in `domain/`. | Every score and ranking must be explainable and reproducible. A model can propose evidence; it cannot decide a score, a role or a path. |
| **The backend is the authority.** Every Convex function checks membership and role; the UI only displays. | The browser is untrusted. Workspace isolation cannot depend on client behavior. |
| **Evidence carries provenance.** Every fact has a source, an excerpt, a verification result and an origin. | A sales team should be able to defend any claim it repeats to a customer. |
| **Unknown is not zero.** Missing evidence is excluded from fit and shown as coverage. | Prevents thin evidence from looking like a weak account, or a strong one. |
| **Paid calls are explicit, capped and never retried blindly.** | A retry on an ambiguous billed call can silently double-charge. |
| **Convex owns orchestration.** Workflow and Workpool provide journaling, retries and concurrency (D22). | Building a second journal or lease manager adds risk without benefit. |

## 2. System overview

```mermaid
flowchart TB
  subgraph Browser
    UI[Next.js 16 / React 19 app]
  end
  CLERK[Clerk: sign-in, JWT]
  subgraph Convex[Convex backend]
    FN[Queries and mutations<br/>requireMember on every call]
    WF[Workflow + Workpool<br/>import, research, discovery]
    ACT[Node actions<br/>external I/O only]
    DB[(29 tables)]
  end
  DOM[domain/: pure TypeScript]
  CMS[CMS datasets]
  CL[Claude API]
  SF[Sixtyfour]
  WEB[First-party pages]
  UI --> CLERK
  UI -->|JWT| FN
  FN --> DB
  FN --> DOM
  FN --> WF --> ACT
  ACT --> CMS & CL & SF & WEB
  ACT -->|record IDs, results| FN
```

| Layer | Owns | Does not own |
|---|---|---|
| Next.js (`app/`) | Presentation, view state, fixture preview | Any decision or authorization |
| Clerk | Identity (who is signed in) | Roles and workspace membership |
| Convex functions (`convex/`) | Authorization, transactions, indexes, audit, budgets, idempotency | External I/O (done in actions) |
| Convex Workflow / Workpool | Durable steps, journal, concurrency, and retries for non-paid steps (the paid research and discovery steps never retry) | Business idempotency, budgets, authorization |
| `domain/` | Pure rules: qualification, evidence, eligibility, paths, credit accounting | Database, network, clock, UI |
| Actions (`*Actions.ts`) | The only code that calls Claude, Sixtyfour, CMS or the web | State changes (they call internal mutations) |

Dependencies point inward: the UI calls Convex; Convex calls `domain/`; `domain/` imports no UI, Convex or provider package (checked by `tests/domain-independence.test.ts`). The Convex project registers two Workflow instances (`convex/convex.config.ts`): a general one, and a dedicated `leadershipWorkflow` whose own pool caps provider concurrency at two across all workspaces (D38).

## 3. Repository map

| Path | Contents |
|---|---|
| `domain/qualification/` | `policy.ts` (weights, thresholds), `config.ts` (strategy, policy key), `evidence.ts` (the only research-signal to dimension mapping, freshness), `score.ts` (engine), `status.ts` (labels) |
| `domain/research/` | Response validation, attribution, verification, independence, budget, prompt |
| `domain/people/` | Identity, eligibility, roles, provider normalization, sanitizing, credit accounting |
| `domain/network/` | Edge validation, path derivation and ranking, provider interface, synthetic scenario |
| `domain/discovery/`, `domain/opportunities/`, `domain/outreach/` | Account selection, capability matching, draft and brief rules |
| `convex/` | One module per area (`organizations`, `research`, `leadership`, `network`, `notes`, `lifecycle`, `qualificationStrategy`, `outreach`, `discovery`, `workspaceViews`, ...); `lib/` shared helpers; `schema.ts` |
| `app/` | `(app)/` signed-in routes, `_components/`, `_lib/` view helpers, `dev-preview/` fixture preview |
| `fixtures/`, `scripts/`, `e2e/`, `tests/` | Sanitized fixtures, tooling (including `gate.ts`, `secrets.ts`), browser tests, domain tests. Backend tests are `convex/*.test.ts` |

## 4. Data and authorization

**CMS ingestion.** Three public CMS datasets (roster, PY2024 results, participants) are downloaded from pinned URLs by an import workflow (`convex/importWorkflow.ts`, `ingestion*.ts`). The server verifies the SHA-256 of the original bytes, drops contact columns at parse time, accounts for every row (accepted, rejected, duplicate, non-record), and activates a snapshot with a compare-and-set on the active-snapshot pointer, so a failed or concurrent import never leaves a half-active dataset. Re-importing identical bytes is a no-op. An account's identity is `(workspace, namespace "mssp", ACO ID)`; names are history, so a rename does not create a new account (D21, D27). ACOs that leave the roster become `historical_only`, never deleted.

**Authorization.** Clerk proves who the caller is. Roles (`admin`, `analyst`, `reviewer`, additive) live only in the `memberships` table and are read on every call by `requireMember` (`convex/lib/auth.ts`). A caller with no membership gets NOT_FOUND, so a workspace's existence is not disclosed. Every row carries `workspaceId`, and `assertOwned` turns a cross-workspace ID into NOT_FOUND. Audit events (`auditEvents`) record actor, action and resource ids, never free text.

**Tables (29), by area** (`convex/schema.ts`):
- *Tenancy and sources:* `workspaces`, `memberships`, `datasetState`, `sourceSnapshots`, `sourceRecords`, `importRejections`, `organizations`
- *Strategy and review:* `qualificationStrategies` (immutable revisions), `accountReviews` (append-only), `accountStates` (current), `discoveryBatches`, `discoveryItems`, `shortlist` (legacy, D44)
- *Research and outreach:* `researchRuns`, `evidenceChecks`, `researchSummaries`, `aiBudget`, `aiUsageEvents`, `outreachDrafts`, `approvals`
- *People and network:* `professionals`, `affiliations`, `evidenceClaims`, `leadershipRuns`, `providerBudgets`, `networkEdges`, `suppressions`
- *Context and audit:* `accountNotes`, `auditEvents`

Convex indexes are not unique constraints, so uniqueness is enforced by an indexed lookup plus a transactional insert, and concurrency is tested rather than assumed.

## 5. Deterministic qualification

Rules and worked examples are in [QUALIFICATION_POLICY.md](QUALIFICATION_POLICY.md). In short:

- **Six predefined dimensions** (Operational need, Financial signals, Value-based care alignment, Adoption readiness, Scale, Timing), each Strong (100), Moderate (50), Not met (0) or Unknown (excluded). Default weights 25/20/20/15/10/10 (`domain/qualification/policy.ts`).
- **Fit versus coverage.** *Observed fit* is the weighted average over known dimensions. *Evidence coverage* is the sum of known weights. They are shown together and ranked separately (D35): an 80-fit account with CMS-only coverage does not outrank a better-evidenced one on fit alone, and evidence volume never raises a score.
- **Strategy revisions.** A workspace may toggle dimensions and set integer weights that total exactly 100. Each save inserts a new immutable revision (`qualificationStrategies`); reset inserts a new revision holding the defaults. Saves are compare-and-set on the expected revision, so exactly one of two concurrent saves wins. Disabled dimensions keep their configured weight but count for nothing, and Disabled is distinct from Unknown.
- **Policy key.** A 12-character hash of the semantics version, the signal-mapping version, and each dimension's enabled state and weight (`policyKeyOf` in `config.ts`). It labels every score, discovery batch and review with the policy that produced it, and it is part of the outreach evidence fingerprint. The signal-mapping version is `signals-v4` (D51); the default key is `d22ff8067063`. The key is recomputed at read time under the current semantics, so saved strategy revisions pick up a version change without a data migration.
- **One engine.** Directory, account detail, shortlist, discovery, dashboard and outreach all score through `scoreOrganization` with the active strategy (`convex/lib/scoredOrgs.ts`, `orgContext.ts`).

### Evaluation-date freshness (D50)
Time-bound research evidence ages against an explicit evaluation date (`asOf`), not the date the research ran. `QualificationInput.asOf` is required, so no consumer can silently fall back to the run date, and the domain reads no clock. `convex/lib/evaluation.ts` supplies today's UTC date.

- Administrative hiring counts while the posting is 0 to 60 whole days old; a posting dated one day in the future is tolerated for time zones.
- Timing and financial research evidence needs an evidence date within 365 days. Need and readiness do not age.
- Scores are recomputed whenever a query or mutation reads them, using that read's UTC day. **There is no scheduler.** A page left open keeps its score until its query re-runs (data change or reload), because Convex does not re-run a query merely because time passed. Consumers evaluated on the same UTC day agree.
- Ageing never deletes anything: the finding stays in the research record, and the dimension says how many findings aged out. A past evaluation reproduces from its date.
- Approvals: no time-driven invalidation exists. The outreach fingerprint includes the run, policy version, numerator, coverage, the status of every dimension (`dimensionKeyOf`, D51) and the eligible-evidence key, computed at read time and compared with each approval, so when ageing or a rule change alters a score or any single dimension the approval is stale at the next read. The per-dimension component exists because numerator and coverage can coincide for different outcomes. Ageing or relabelling that changes none of these (for example an aged posting beneath Strong need) leaves the approval valid, because the brief it approved is unchanged.

## 6. Research pipeline and evidence verification

`research.startResearch` reserves budget atomically, then a one-step workflow runs one Claude action (`researchActions.ts`, `lib/anthropicResearch.ts`) with search and fetch limits. The paid step has `retry: false`. The model returns findings; it never returns a score.

A finding becomes **eligible evidence** only if all hold (`domain/research/`, D29):
1. Its excerpt is independently verified against the fetched page (`verification.ts`, `checks.ts`).
2. Attribution is `direct` (the ACO) or `participant` (a CMS-listed participant). Parent-company, context and unresolved evidence is shown but never counted (`attribution.ts`). The application re-derives attribution; a model label can demote but never promote. Since D51 the ACO name, its ID or a participant name must appear in a cited source's URL or excerpt, and a source carrying the name must itself have a verified excerpt (`corroborated`, set in `assess.ts`). The model-written statement and the model-supplied source title never establish attribution; the statement can only demote (other program, negation, program-wide scope).
3. Confidence is medium or high.
4. Repeated reports of the same source count once (independence groups).

Signals map to dimensions in exactly one place, `domain/qualification/evidence.ts`. Each finding also carries an optional `evidenceNature` label (`documented_need`, `reported_measure`, `other`; D51). It is demote-only: for Need, the burden signals `workforce_or_capacity` and `quality_performance_pressure` count only when the label is `documented_need`, so a reported measure or performance gap is an eligible fact but never operational need. Validation maps a missing or invalid label to `unspecified`, which is demoted (new runs fail closed). **Legacy evidence:** findings stored before the field existed have no label at all and are scored exactly as before; nothing is migrated, because the label lives inside the stored result (a `v.any()` field) and scoring is recomputed from stored data on every read. **Limits of model-supplied signal labels:** the model chooses a `signal` such as `workforce_or_capacity`, and the app accepts it only alongside an eligible, verified, attributed fact whose topic matches the dimension. Verification proves the excerpt exists on the page, not that the claim is true or that the label is correct. Administrative hiring is the one signal with extra deterministic checks on the statement (a relevant role, no "expired/filled" wording, a day-precise date), never reaching Strong (D49).

## 7. Decision-maker discovery (Sixtyfour)

`leadership.startDiscovery` creates one `leadershipRun` per ACO (a batch of up to 10 is executed by one workflow in waves of two, on a dedicated `leadershipWorkflow` instance whose workpool caps provider calls at two across all workspaces; one active batch per workspace). The adapter (`lib/sixtyfour.ts`) calls Company Intelligence; a fixture provider answers only for synthetic ACOs (`lib/fixtureProvider.ts`).

- **Live calls are off by default.** They run only if `providerBudgets.limitTenths` is above zero and `SIXTYFOUR_API_KEY` is set on the deployment. In the primary local workspace the key is unset and the budget limit is 0 (the spending history is kept). The integration was validated once in a separate, since-deleted local environment, and once in the primary workspace under D52 (one run, one account). See "Live integration validation" in [DEV_SETUP.md](DEV_SETUP.md).
- **Reservation and settlement** (`domain/people/credits.ts`, D41): a run reserves 0.5 credits before the call; success settles at the reported charge; a run that never reached the provider (no key configured, skipped, or refused at admission) costs nothing; every other outcome that is not an exact reported charge settles at the full reservation, including provider refusals (401, 402, 422, 429), timeouts, 5xx, network errors and an accepted job without a result. Billing is never assumed free, because the provider documentation does not say whether a refusal is billed. Credits are integer tenths.
- **Idempotency:** the provider `Idempotency-Key` is derived from the run id, so a repeated POST returns the same job. The paid step is never retried, by the adapter, the workflow step (`retry: false`) or the workpool (a single attempt), so the key only protects against a repeated submission. Authentication, insufficient-credit and unexpected-charge outcomes halt the batch, and the remaining runs are released without calling the provider; a charge above the expected tier price stops it. **Freshness:** a start without `refresh` skips an ACO whose latest completed run is at most 30 days old (`skipped_fresh`: no reservation, no charge, stored people kept). The UI's Refresh button always sets `refresh`, bypasses that window and makes a new paid request when enabled; it is disabled only when live discovery is off or the remaining budget is below one reservation.
- **Stored fields** are allow-listed (name, title, employer text, profile URL as a string never fetched, source URLs, short excerpts with contact patterns stripped). Raw responses and contact data are never stored (D40).
- **First-party verification** (`domain/people/verify.ts`) fetches the ACO's own pages with the existing bounded, SSRF-guarded fetcher and requires the person's name near a matching role phrase. PDFs are not machine-checkable and need reviewer confirmation (D39).

## 8. Professional identity, eligibility, suppression and deletion

A person is one canonical `professionals` row; roles and employers are `affiliations`; every claim is an `evidenceClaims` row with a source kind, verification state and date. Identity merges require an exact profile key **and** compatible names; a key match with incompatible names creates a separate person and a conflict flag, never a merge (D36, `domain/people/identity.ts`).

Eligibility (`domain/people/eligibility.ts`) is derived from verified claims, never from provider confidence:
- **Verified leadership:** machine-verified or reviewer-confirmed first-party evidence of a current ACO role.
- **Relevant stakeholder:** credible identity and role with a documented connection.
- **Candidate:** everything else. Candidates are not counted, not used for paths and never called decision-makers. Evidence older than 12 months demotes.

**Suppression and deletion.** `lifecycle.deleteProfessional` (admin only, one transaction) hard-deletes the person, their affiliations, claims and every dependent edge, keeping only SHA-256 suppression keys (profile key, name with employer, name with target ACO) and an audit event of ids and counts. Persistence checks the keys inside its own transaction, so a deleted person cannot be recreated by an in-flight or repeated discovery. Limits are documented in [DATA_LIFECYCLE.md](DATA_LIFECYCLE.md): hashes are pseudonymous, and deletion does not reach backups, earlier free text or provider systems.

## 9. Network edges and introduction paths

All network data becomes rows in `networkEdges` through `network.addEdge`, regardless of source (`manual`, `synthetic`, or a future `valley`, currently `not_configured`; `domain/network/provider.ts`). Beacon members and intermediaries are `professionals` (`kind` `beacon_member`, or a person with no ACO role). An edge is identified by workspace, kind and the unordered pair of people.

- **Relationship** edges need a strength (`connected`, `established`, `strong`); `strong` also needs an evidence URL or a note of at least 20 characters, plus a named confirmer. **Association** edges (shared employer, board service, documented collaboration) need an evidence URL and are not relationships. Weak ties such as a shared university are not representable.
- **Path classes:** `direct` (Beacon member to target), `one_intermediary` (member to an outside intermediary to target) and `potential` (member to intermediary by relationship, intermediary to target by association only).
- **Eligibility:** only verified leaders and relevant stakeholders can be targets, over active, non-suppressed, non-conflicted people. An intermediary or association can never raise a target's eligibility.
- **Bounded traversal:** at most 500 edges per member, 200 per target, 20 targets per ACO and 50 members per workspace, one intermediary maximum. There is no graph database and no recursion (`domain/network/paths.ts`, D37).
- **Ranking** is lexicographic with no numeric score: supported relationships before potential; stronger weakest link; fewer hops; verified leadership before stakeholder, then executive, operational, clinical; fresher before stale (an edge last confirmed over 18 months ago sorts after fresh ones); then a stable key. Freshness advances only on authenticated confirmation, never on re-import.

**Worked example** (the fictional demo at `/dev-preview/demo`). Two Beacon members and two intermediaries; Avery is a verified ACO Executive, Morgan a verified Medical Director.

| Rank | Path | Class | Weakest tie | Why it sits here |
|---|---|---|---|---|
| 1 | Riley to Morgan | direct | strong | Strongest tie, no hops |
| 2 | Jordan to Pat to Avery | one intermediary | strong | Both ties strong; ranks below 1 only because it needs a hop |
| 3 | Riley to Avery | direct | connected | Weaker tie than 1 and 2, so it falls below them despite having no hop |
| 4 | Riley to Lee to Avery | potential | strong (member tie) | Lee and Avery share documented board service, an association, not a relationship |

The potential path ranks last even though its member tie is strong, because an association is not evidence that anyone knows anyone.

## 10. Dashboard, notes and data isolation

- **Dashboard.** `workspaceViews.overview` and `network.peopleOverview` compute people and path counts in one bounded workspace-wide pass using the same eligibility and path functions as the account page. Caps (300 people, 40 targets, 50 edges per target, 200 shortlist rows) are reported: when one is reached the response says `truncated` and counts are lower bounds.
- **Notes.** `convex/notes.ts` stores plain-text, user-entered, unverified context (2,000 characters, 100 per account, no contact patterns). No scoring, research, introduction or outreach module reads them; a test scans the sources to prove it. Audit events hold ids only. Author or admin may edit or delete; deletion is a hard delete.
- **Synthetic versus real.** Synthetic professionals and edges may connect only to each other and only to synthetic `SYN-` accounts (D33). The fixture provider answers only for synthetic ACOs. The `/dev-preview` routes read fixtures, never Convex, and are 404 in production builds and on the signed-in server unless `GS_DEV_PREVIEW=1`. The dashboard never counts synthetic people.

## 11. Outreach and approval
Drafts are generated only from eligible verified facts and carry a placeholder recipient. A reviewer approves an exact draft version; the approval stores the content hash, the evidence fingerprint and a brief snapshot. Editing creates a new version and the prior approval no longer matches. Nothing is sent: there is no email, CRM or LinkedIn integration.

## 12. Trade-offs we chose

| Decision | Chosen | Alternative and why not |
|---|---|---|
| Scoring | Deterministic rules over verified evidence | LLM-scored qualification: non-reproducible, hard to audit, rewards fluent text |
| Fit and coverage | Separate, both shown | One blended score hides how much is unknown |
| Decision-makers | Conservative: candidates are never counted | Counting provider output inflates trust in unverified data |
| Identity | One canonical person, shared schema | Per-source copies drift and make deletion unreliable |
| Graph | Bounded traversal to one intermediary | Unrestricted search is costly, hard to explain and invites inferred ties |
| Relationships | Evidence-backed edges only | Inferring "probably knows" would fabricate intelligence |
| Network source | Manual entry first | Valley access is unconfirmed; the edge shape lets it plug in later |
| Strategy changes | Immutable revisions | In-place edits make old scores and approvals irreproducible |
| Provider billing | Reserve high, settle conservatively, never retry paid steps | Optimistic billing can understate spend |
| Freshness | Evaluated on read, no scheduler | A scheduler adds a moving part; the cost is that an open page does not expire by itself |

## 13. Deliberately not built
Automatic outreach or email, CRM, LinkedIn scraping, personal email or phone collection, a graph database, a second orchestration or retry engine, scheduled research or score refresh, immutable export records, outcome tracking, PY2025 scoring, a bulk deletion or suppression-resolution tool, and PDF text extraction. The reason in each case is scope, risk or an unconfirmed dependency; see [MVP_BACKLOG.md](MVP_BACKLOG.md).

## 14. What has been verified, and how
Definitions: **Implemented** means code exists. **Automated** means covered by unit, backend or browser tests. **Authenticated locally** means exercised by a signed-in user against the local deployment. **Standalone experiment** means validated outside the app. **Through the application** means exercised end to end in the running app.

| Capability | Implemented | Automated | Authenticated locally | Standalone experiment | Through the application |
|---|---|---|---|---|---|
| CMS ingestion and qualification | yes | yes | yes | n/a | yes |
| Strategy editor, revisions | yes | yes | not yet verified for the final build | n/a | no |
| Claude research and outreach drafts | yes | yes | n/a | n/a | yes (MVP runs, recorded) |
| Administrative hiring and freshness | yes | yes | no | n/a | no live run |
| Sixtyfour discovery | yes | fixtures only | single-account tests: isolated local environment, and the primary workspace under D52 | access and feasibility confirmed | **two controlled live requests (one account each); key removed, primary workspace unconfigured; D52 data is temporary** |
| People, network, deletion (manual data) | yes | yes | partly (earlier milestones) | n/a | no provider data |
| Account notes | yes | yes | no | n/a | no |
| Valley | adapter stub only | n/a | n/a | not confirmed | not configured |
| Convex cloud deployment | n/a | n/a | n/a | n/a | blocked (team disabled) |

Details of the final gate and the outstanding manual checks are in [DEV_SETUP.md](DEV_SETUP.md).
