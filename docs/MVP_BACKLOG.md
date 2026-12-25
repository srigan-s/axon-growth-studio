# Deferred and unbuilt work (reconciled through V2, D50)

This replaces the MVP-era backlog, most of which has been built (research, outreach, discovery briefs, strategy-driven discovery). The old list is in Git history. Functional development is frozen; nothing below is in progress.

## Deliberately not built
| Item | Why |
|---|---|
| Automatic outreach, email, CRM writes, reply or calendar automation | Out of scope by design; drafts need explicit human approval and nothing is sent (A07, A08) |
| LinkedIn scraping or automation | Terms and compliance risk; provider-sourced profile URLs are stored as text and never fetched |
| Collecting or guessing personal email or phone | Privacy risk; contact columns are dropped at ingestion and contact patterns stripped from provider text |
| Graph database or unbounded path search | Bounded traversal to one intermediary is explainable and sufficient; unrestricted search invites inferred ties |
| Inferred or scored relationships | Would fabricate relationship intelligence; only evidence-backed edges are used |
| A second orchestration journal, retry engine or lease manager | Convex Workflow and Workpool already provide them (D22) |
| Scheduler for research or score freshness | Adds a moving part; scores are evaluated on read instead (D50) |
| LLM-generated scores, rankings or authorization | Deterministic logic is required for explainability |
| Medicare Advantage and independent practices | Schema leaves room; no adapter built |

## Deferred, planned if the work continues
- **People-discovery column in the accounts table** (deferred at M4.2 approval).
- **Shortlist reconciliation (D44):** make `accountStates` the authority via dry run, idempotent backfill and read switch, then retire the legacy `shortlist` table.
- **Suppression resolution and bulk tools:** there is no way to lift a suppression or delete in bulk. An ambiguous same-name refusal stays refused (see [DATA_LIFECYCLE.md](DATA_LIFECYCLE.md)).
- **PDF text extraction (D39):** PDFs are reported as not machine-checkable and need reviewer confirmation.
- **Immutable export records and outcome tracking** (original P09, P12): approval keeps a brief snapshot, but there is no separate export record and no manual outcome log.
- **PY2025 results and AIP/PSS spend-plan files:** need verified dictionaries; PY2025 is not scored (D23, D27).
- **Workspace administration UI** (invite members, change roles): the backend function `memberships.setRoles` exists and is tested; there is no UI.
- **Import administration:** rejection-report viewer, per-snapshot detail page, scheduled re-checks.
- **Evaluation:** the labelled-fixture evaluation in [EVALUATION.md](EVALUATION.md) was never run.
- **Calibration:** weights, thresholds and statuses are product defaults. Validating them against outcomes needs Beacon data and input.
- **Test speed:** the backend suite takes several minutes because each test imports the 511-record roster. Building the fixture once per file is the known option. The earlier hook-timeout instability was fixed by configuration (D31) and remains an observed risk under load.

## Waiting on something external
| Dependency | Blocks |
|---|---|
| Sixtyfour provider terms: retention, whether Beacon staff count as the provider's own customers, treatment of LinkedIn-derived data, whether hashed suppression keys satisfy an erasure notice | Any live provider use beyond the controlled single-account validation |
| A configured `SIXTYFOUR_API_KEY` and a non-zero provider budget | Live discovery in the primary workspace |
| Valley API access and relationship data | Automated network import (manual entry is the fallback) |
| A working Convex cloud team | Any hosted deployment; Workflow concurrency on a cloud backend |
| Retention, privacy and commercial authorization (D12) | Public hosting or real campaigns |
| Beacon's ICP, budget thresholds, handoff destination (D13) | Calibration and any integration |

## Known quality debt
- 171 Biome lint warnings (existing baseline, no errors). They were not introduced by V2 work and were not cleaned up.
- Authenticated checks of the newest features are outstanding; see the status table in [DEV_SETUP.md](DEV_SETUP.md).
