# Growth Studio V2 — Product and Implementation Specification

> **Status: approved scope, frozen; implementation complete through M4.5 on branch `feat/v2-growth-studio`.** This is the plan of record, not an as-built description. Where it differs from the code, see [PRD.md](PRD.md) (status), [ARCHITECTURE.md](ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md) (D43 to D50).


## 1. Objective

Evolve Growth Studio into a scalable, evidence-backed account intelligence platform that helps Beacon identify relevant ACOs, discover decision-makers, understand operational needs and identify actionable warm introduction paths.

Prioritize a clean, thoughtfully designed and technically defensible MVP for the December 21, 2026 walkthrough.

## 2. Product priorities

### P0 — Core take-home requirements
- Discover relevant ACO decision-makers.
- Identify direct and one-intermediary introduction paths.
- Support scalable, user-initiated individual and batch discovery.
- Provide evidence-backed professional identities, roles and affiliations.
- Prioritize stronger professional relationships.
- Present actionable results through a polished, understandable interface.
- Maintain a reproducible, documented and tested repository.

### P1 — Supporting improvements
- Adjustable qualification weights.
- Simplified, defensible qualification semantics.
- Administrative hiring signals.
- Independent account notes.
- Targeted content and navigation improvements.

P1 improvements must not compromise P0 completion, verification or interview preparation.

## 3. Decision-maker discovery

Support individual ACO discovery and batch discovery for selected shortlisted accounts.

Reuse existing Convex asynchronous workflow infrastructure, authorization, audit and budget-control patterns.

Use Sixtyfour Company Intelligence as the primary external discovery provider, supplemented by first-party ACO reporting documents and official organizational sources.

Separate professional identity, role, affiliation and supporting evidence.

### Eligibility

Verified ACO leadership:
- Identifiable professional.
- Evidence-backed current role.
- Verified responsibility within the target ACO.

Relevant stakeholders:
- Credible professional identity and current role.
- Documented connection to the target ACO or an affiliated organization.
- Evidence of functional responsibility relevant to Beacon's workflows and the target ACO.

Exclude generic executives, unsupported affiliations, irrelevant professionals and speculative decision-makers.

Do not treat provider confidence as proof of accuracy or purchasing authority.

### Operational requirements

- Explicit user initiation.
- Freshness-aware caching.
- Bounded provider concurrency and usage.
- Idempotent execution.
- Partial failure handling.
- Source-linked evidence.
- No guessed contact details.
- No automatic outreach.

Initial operational defaults for validation during technical planning:
- Batch size: up to 10 ACOs.
- Provider concurrency: 2.
- Company Intelligence: micro tier.
- Freshness window: 30 days.
- People Search: explicit fallback only.

## 4. Canonical data model

Retain Convex as the database and backend.

Define canonical schemas for:
- Professional identities.
- Professional affiliations.
- Claim-level contact evidence.
- Relationship edges.
- Contact discovery runs and usage.
- Workspace qualification policies.
- Independent account notes.

Reuse existing canonical ACO organizations, workspace membership, authorization and audit infrastructure.

The technical plan must define exact fields, validators, indexes, ownership, uniqueness rules, lifecycle and access patterns.

Do not duplicate canonical ACO identities or match professionals solely by name.

Represent external organizations without polluting the canonical CMS organization dataset.

Address provider data permissions, retention, suppression and deletion requirements before persisting real provider data.

## 5. Warm introductions

Support three distinct categories:

1. Direct professional connection.
2. Warm introduction through one intermediary, with supported relationship edges.
3. Potential introduction opportunity based on a known Beacon connection and a documented professional association.

Do not represent shared employment, board membership or collaboration as proof of an interpersonal relationship.

Exclude weak associations such as broad industry membership, shared universities or unsupported organizational overlap.

### Ranking

Use deterministic, explainable ranking based on:
- Relationship evidence and strength.
- Number of intermediaries.
- Target relevance.
- Evidence freshness.
- Stable tie-breaking.

Prioritize stronger professional ties. Avoid arbitrary numerical relationship-strength formulas.

Limit traversal to direct connections and one intermediary. No dedicated graph database or unbounded traversal.

### Network providers

Use a shared network data contract for:
- Valley, conditional on authorized access and verified API capabilities.
- Manual professional connection input.
- Clearly labeled synthetic preview and test fixtures.

All sources must use the same canonical relationship model, traversal algorithm, ranking logic and UI.

The fallback must demonstrate the same functional introduction experience as a future Valley integration without implying access to Beacon's real network.

## 6. Qualification policy

Retain the six existing qualification dimensions:
- Need.
- Financial.
- Value-based care.
- Readiness.
- Scale.
- Timing.

Support one active, versioned workspace policy with integer weights totaling 100%.

Retain predetermined signal definitions. Do not introduce custom signal builders or nested signal weights.

### Scoring simplification

Retain weighted observed fit and separate evidence coverage.

Replace source-count-driven qualification tiers with explicit, defensible criteria reflecting signal relevance and strength.

Proposed dimension statuses:
- Strong.
- Moderate.
- Not met.
- Unknown.

Unknown evidence must not be treated as zero.

Define exact dimension criteria, numerical mappings, ranking behavior and disposition rules for approval before implementation.

Ensure every retained disposition is reachable using valid domain inputs.

Do not present qualification scores as calibrated conversion probabilities.

Avoid ranking dominated by organizational scale or volume of public information.

### Discovery filters

Include zero and negative savings ACOs by default.

Do not infer operational pain solely from negative savings.

Remove unnecessary default filters that duplicate weighted qualification criteria.

Retain meaningful explicit user-controlled filters.

### Policy consistency

Use shared scoring functions and the active workspace policy across all consumers.

Preserve historical policy references where necessary for reproducibility and existing approval safeguards.

Policy identity must account for scoring semantics and signal definitions, not only weights.

## 7. Research and account intelligence

Retain the existing research verification, evidence attribution and conservative eligibility safeguards.

Establish one canonical signal registry with explicit mappings to qualification dimensions. Avoid competing signal and topic taxonomies.

Add relevant administrative hiring signals using predefined eligibility criteria.

Hiring evidence indicates possible operational need, not confirmed understaffing or inefficiency.

Parent-system evidence remains contextual unless its relevance to the target ACO is established.

Retain existing Beacon workflow opportunity mapping as evidence-backed hypotheses.

Do not fabricate internal workflow problems, ROI, hours saved or customer impact.

Add independent account notes without automatically modifying scores or verified relationships.

## 8. Existing state and schema improvements

Establish accountStates as the authoritative source for current shortlist membership.

Preserve append-only account review history.

Plan safe reconciliation and migration of legacy shortlist records before removing redundant storage.

Do not delete legacy tables until existing records, consumers and compatibility requirements are verified.

Use explicitly typed schemas for new V2 data.

Improve existing untyped research contracts only where necessary for correctness or V2 dependencies. Avoid unrelated historical data migrations.

Preserve existing outreach functionality, approval safeguards and versioning. Defer further outreach investment.

## 9. UI and navigation

Preserve the existing visual identity and polished screen layouts.

### Approved navigation direction
- Retain existing Shortlist and Opportunities screens.
- Add one combined People and Introductions account tab.
- Rename Research to Signals where consistent and low-risk.
- Add a compact account notes section to Overview.
- Remove redundant primary navigation links only when functionality remains accessible.
- Retain Activity for execution transparency.
- Defer broad route renaming and dashboard redesign.

### Content-first polish

Review existing screen content and classify components as:
- Retain: useful, accurate and actionable.
- Repurpose: visually effective but redundant, irrelevant or misleading.
- Extend: new functionality requires additional UI.

Prefer content swaps within existing visual compositions.

For each proposed swap, identify:
- Existing screen and component.
- Current content.
- Proposed replacement.
- Product rationale.
- Authoritative data source.
- Aggregation and empty-state behavior.
- Expected visual impact.

Prioritize decision-maker coverage, introduction opportunities and operational signals over secondary seller-oriented metrics.

Do not invent metrics or backend functionality to fill existing cards.

Obtain approval for materially new People and introduction-path layouts before implementation.

Capture baseline and post-change screenshots of affected screens.

## 10. Implementation milestones

M0 — Engineering baseline: complete.

M1 — Consolidated technical plan:
- Inspect exact existing contracts and extension points.
- Define schemas, invariants, business rules and access patterns.
- Resolve qualification semantics.
- Define safe compatibility and migration strategy.
- Map affected screens and proposed content swaps.
- Establish file-level scope and acceptance criteria.

M2 — Decision-maker discovery:
- Canonical professional and evidence schemas.
- Sixtyfour adapter and first-party verification.
- Individual and batch discovery.
- People interface and evidence review.

M3 — Warm introductions:
- Canonical relationship schema.
- Network provider interface and manual fallback.
- Deterministic traversal and ranking.
- Introduction interface.
- Valley integration only if authorized and technically feasible.

M4 — Supporting improvements:
- Qualification policy and scoring.
- Canonical signal registry.
- Administrative hiring signals.
- Independent account notes.
- Targeted UI content improvements.

M5 — Verification and repository polish:
- Targeted regression tests.
- Full engineering gate.
- End-to-end workflows.
- Visual regression inspection.
- Security and data-handling verification.
- Accurate architecture, setup and product documentation.
- Reproducible synthetic demonstration.

M6 — Technical mastery:
- Explain each feature's problem, data flow, logic and limitations.
- Review material architectural decisions and trade-offs.
- Prepare the technical walkthrough and shared project brief.

## 11. Out of scope

- Automatic email sending.
- CRM integration.
- Fully autonomous prospecting.
- LinkedIn scraping.
- Graph database.
- New orchestration framework.
- Custom qualification signal builder.
- Unbounded relationship traversal.
- Unsupported customer impact claims.
- Broad UI redesign.
- Speculative abstractions and unrelated refactors.

## 12. Open dependencies and approval requirements

- Valley access and API capabilities remain unconfirmed.
- Provider storage and usage permissions require clarification.
- Exact schema contracts and migration strategy require technical review.
- Exact qualification criteria and numerical mappings require approval.
- Proposed UI content swaps and new layouts require approval.

Do not assume these dependencies are resolved.

## 13. Definition of done

The MVP must demonstrate an end-to-end account-to-decision-maker-to-introduction workflow using genuine shared business logic and appropriately sourced or clearly labeled synthetic data.

All implemented features must be understandable, evidence-backed, visually consistent, tested and documented.

The repository must accurately communicate what is implemented, what is simulated, what remains conditional and why material engineering decisions were made.