# Evaluation plan

> **Proposed plan; no evaluation has been run.** The targets below are proposals, not results. The tests that do exist are automated unit, backend and browser tests (see [DEV_SETUP.md](DEV_SETUP.md)).

Versioned fixtures, labels authored independently of model outputs; split development and held-out evaluation by organization to avoid leakage. Proposed 40 scenarios: 15 development, 25 held-out (include strong/weak fit, missing budget, stale/contradictory data, duplicate names, suppression, injected source instructions, unsupported capability, invalid recipient). Small sample is directional; publish counts/denominators and limitations. Real source excerpts date-stamped and minimized; synthetic adversarial fixtures marked. No patient data.

| Metric | Definition | Proposed target |
|---|---|---|
| Signal precision | supported correct extracted signals / all extracted signals | >=95% |
| Signal recall | correctly extracted labelled signals / all labelled signals | >=85% |
| Grounding | supported factual clauses / all factual clauses (independent review) | >=98% |
| Precision@10 | relevant top 10 / 10 (only if >=10 candidates) | >=80% |
| nDCG@3 | DCG/ideal DCG with 0–2 graded workflow relevance | >=0.85 |
| Unsupported budget claim | count of false confirmed-budget assertions in approved outputs | 0 observed |
| Policy bypass | unauthorized approval/export or suppressed export | 0 observed |
| Deterministic tests | expected scores, transitions, idempotency, source mappings | all critical pass |
| Operational | research latency p50/p95, calls/cost per org, partial rate | measure, baseline before tuning |

Precision/recall report micro counts and per-category where sample permits; absent denominator N/A not 100%. Grounding reviewer checks semantic support, not just citation existence. Ranking relevance labels specify segment and fit independently of current rubric; compare to scale-only and simple VBC+scale baselines using same candidate set; no conversion prediction claim. nDCG graded labels independent from matching rules; omit queries with IDCG=0 and report count. Keep prompt version, model ID, policy/catalog version, source hash and runner version. Re-run same frozen evidence when comparing prompts; live search separate freshness evaluation. Record cost and run failures, do not drop failures from denominator without reporting.

## Golden cases
G01 full evidence expected score; G02 missing finance remains unknown and no priority; G03 high score low coverage research required; G04 explicit no budget nurture; G05 suppression overrides all; G06 contradictory evidence needs review; G07 duplicated source does not inflate score; G08 current roster unmatched historical finance; G09 stale timing unknown; G10 MA contract identity not merged by name; G11 unsupported pricing blocked; G12 edited draft reapproval; G13 evidence correction blocks export; G14 idempotent import and export; G15 cancellation/fencing; G16 unauthorized workspace; G17 tool budget exhausted partial; G18 injection/SSRF; G19 invalid recipient; G20 offline fixture complete happy path; G21 historical-only organization excluded from default discovery and reactivated to the same record on a later roster; G22 zero or negative signed earned amount creates no budget-constraint signal; G23 AIP funding total not added to itemized spending; G24 conflicting AIP indicators preserved with provenance; G25 exact duplicate participant rows collapsed with accounting retained; G26 duplicate names with different IDs remain distinct; G27 name change under a stable ID recorded in name history; G28 interrupted import preserves the previous active snapshot; G29 contact fields never stored or logged; G30 cross-year percent unit change (PY2024 0-100 vs PY2025 0-1) not compared without conversion.

## Test layers
Vitest pure logic/parser; convex-test backend auth, concurrency and policy; mocked provider integration; Playwright authenticated test workspace (never bypass production auth); live eval opt-in with capped budget; fault injection provider timeout, 429, malformed JSON, duplicate callback, crash between call and commit, stale worker and suppression race. CI runs offline deterministic tests; model eval report manual gate for prompt changes. No achieved metrics until execution. Commercial feedback is manual observed event, not synthetic conversion claim; eventual prospective evaluation requires Beacon-authorized pilot and outcome owner.
