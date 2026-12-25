# Product requirements (as built, through V2)

Independent, Beacon-inspired prototype built as an interview deliverable. It is not affiliated with Beacon Health, and nobody at Beacon has validated its scoring method or its outputs. Product direction was set by the project owner and by feedback from a Beacon stakeholder call; engineering defaults are ours and are labelled as such.

## Problem and users
A healthcare AI vendor selling administrative automation into Medicare Shared Savings Program (MSSP) ACOs has to decide, for each of 511 organizations: whether it plausibly needs the product, who decides, and whether the team has a credible way in. Founder-reported friction motivates the concept; Beacon's actual process, conversion history and pricing are unknown to us, and no gap is asserted as validated.

| User | Goal | Role in the app |
|---|---|---|
| Growth operator or founder | Prioritize accounts, find decision-makers and paths | admin or analyst |
| Forward-deployed engineer | Understand account context and prepare discovery questions | analyst |
| Reviewer | Approve exact outreach drafts and confirm claims | reviewer |
| Workspace admin | Strategy, network members, imports, deletion | admin |

Roles are additive and enforced server-side. There is one workspace and no public sign-up.

## What was asked, and what we decided
Source of the requests: the Beacon stakeholder call (December 2026), as checked against its transcript by the project owner. Requests are paraphrased, not quoted. Everything in the second table is our own engineering or product choice and was not requested.

### Explicit requests and feedback
| # | What was said | How it was addressed | Status |
|---|---|---|---|
| 1 | Identify the key decision-makers at ACOs | Decision-maker discovery with first-party verification | Implemented and tested against fixtures; one controlled single-account live test passed in an isolated local environment; primary workspace not configured for live use |
| 2 | Find warm introduction paths; warm introductions have historically worked well for Beacon | Ranked introduction paths over team connections | Implemented over manual and synthetic data |
| 3 | Start with predetermined signals and adjustable emphasis (weights); more granular configuration can come later | Six predefined dimensions with adjustable weights | Implemented. Anything more granular is deferred, as the feedback allowed |
| 4 | Administrative and receptionist hiring may be a useful signal, but is not universally meaningful | One recognized signal feeding operational need, capped at Moderate | Implemented. The cap reflects "not universally meaningful" |
| 5 | Allow manual notes and nuanced account context | Account notes, unverified and independent of scoring | Implemented |
| 6 | Existing workflow mapping is a useful starting point for conversations, though its accuracy needs verification | Opportunity matching to eight public Beacon capability references, labelled verified, indicative or context only, as conversation starters | Implemented. Accuracy of the mapping has not been verified by Beacon |
| 7 | Do not over-optimize qualification, given the relatively small set of ACOs | Simple, explainable rules; no tuning or calibration effort | Followed. This is why scoring is uncalibrated and kept deliberately plain |
| 8 | GitHub is the primary technical handoff deliverable | Repository, documentation map and README organized for review | This documentation pass |

### Our own design choices (not stakeholder requests)
| Choice | Reason |
|---|---|
| Six dimension-level on/off toggles with integer weights totaling 100 (D48) | One way to deliver "adjustable emphasis" safely; revisions are immutable |
| Conservative decision-maker eligibility; candidates never counted (D36) | Provider output alone should not be presented as authority |
| Bounded introduction traversal to one intermediary (D37) | Explainability and cost; avoids inferred ties |
| Manual network entry as the data source for introductions | Relationship-data availability from any automated source is unconfirmed |
| Evidence thresholds, 60-day hiring and 12-month recency windows, status values and group cutoffs (D34, D49, D50) | Product defaults to make scores deterministic; not validated by Beacon |
| Provider budgets, reservation and settlement; suppression and deletion; identity rules (D36, D40, D41, D47) | Cost control and privacy risk management |
| Deterministic, explainable scoring with fit shown beside evidence coverage (D34, D35) | Defensibility |
| Human approval of exact drafts; nothing is sent (A07, A08) | Safety. Automatic outreach was neither requested nor built |

Valley integration, automatic outreach and any specific scoring threshold or weight are **not** stakeholder requirements. Valley is mentioned only as a possible future relationship-data source, and is not configured.

## Implemented, deferred and external
**Implemented:** CMS roster, PY2024 results and participant ingestion with pinned hashes; deterministic qualification with versioned strategy revisions and evaluation-date freshness; budget-capped Claude research with independent excerpt verification; Sixtyfour discovery adapter with first-party verification, budget reservation and idempotency; canonical professional identities, affiliations and claims; suppression and transactional deletion; network edges, bounded path derivation and ranking; manual Beacon members and intermediaries; account notes; discovery inbox, review decisions and shortlist; outreach drafts and approval; dashboard; labelled synthetic demo.

**Deferred (deliberately not built):** see [MVP_BACKLOG.md](MVP_BACKLOG.md). Notably: people-discovery table column, scheduled research and scheduled score refresh, bulk delete and suppression resolution tools, PY2025 scoring, Medicare Advantage, immutable export records, outcome tracking, PDF text extraction, retiring the legacy `shortlist` table.

**External dependencies:** for live use in the primary workspace, a configured `SIXTYFOUR_API_KEY` and a provider budget, plus resolved provider usage terms for anything beyond the single-account test (retention, whether Beacon staff count as the provider's own customers, treatment of LinkedIn-derived data); Valley API access and relationship data; a working Convex cloud team for any hosted deployment; a Clerk development app for signed-in use.

**Out of scope:** patient data, EHR or CRM access, automatic outreach or email, LinkedIn scraping, collecting or guessing personal email or phone numbers, graph database, calendar or reply automation, any claim of Beacon affiliation.

## Original journeys, reconciled
| ID | Journey | Status |
|---|---|---|
| P01 | Import a roster snapshot | Implemented. Row accounting, SHA-256 pinning, idempotent reimport |
| P02 | Inspect and filter prospects | Implemented. Unknown stays visible |
| P03 | Research an organization | Implemented. Bounded, read-only, evidence verified |
| P04 | Qualify | Implemented as the D34/D48 model, not the MVP tier model |
| P05 | Match opportunities | Implemented. Hypotheses, never deployment promises |
| P06 | Resolve a contact | Changed. People are professional identities with evidence. No email or phone is collected, so addressed drafts use a placeholder recipient |
| P07 | Draft | Implemented. Drafts are built only from eligible verified facts |
| P08 | Review | Implemented. Edits create a new version; approval binds to an exact version and evidence fingerprint |
| P09 | Export | Reduced. The brief is copied or downloaded as Markdown, and approval stores an immutable snapshot of it; there is no separate export record |
| P10 | Handoff brief | Implemented |
| P11 | Inspect a run | Partial. Research and discovery runs and the audit trail are visible; no per-step trace view |
| P12 | Record outcomes | Not built |

## Metrics and claims
No business outcome is measured or claimed: no conversion, time saved or accuracy figure exists. The planned evaluation (precision, grounding, ranking quality in [EVALUATION.md](EVALUATION.md)) was never run. What exists is automated test coverage, recorded research runs and reproducible deterministic scoring.
