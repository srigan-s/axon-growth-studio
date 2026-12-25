# Block F: product refinement (2026-12-10)

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Independent prototype, not affiliated with Beacon Health. Decision record: D29 in docs/DECISIONS.md.

## F1 Runtime correctness and research reliability
- **Duplicate React keys**: citations now use a stable unique identity (`research:<run>:<finding>` for research, dataset/period/column/value otherwise); distinct evidence is never discarded. An e2e test loads the three researched profiles (all tabs) and fails on any console error or warning.
- **Hydration warning (Grammarly)**: not reproducible in an extension-free browser (Playwright Edge, clean profile, no console warnings on any route). No app code was changed and no `suppressHydrationWarning` was added. If it appears for you, it comes from the extension injecting attributes into `<html>`/`<body>`; disable the extension for localhost.
- **Attribution**: Direct target / Verified participant / Verified parent or affiliate / Industry or regulatory context / Unresolved. Deterministic, name- and program-aware. Evidence about Medicaid ACO, Medicare Advantage, payers or program-wide CMS results never scores as MSSP ACO evidence.
- **Verification**: separate `evidenceChecks` table (outcome per finding source: verified, excerpt not found, page not retrieved, unsupported format, not checked). New runs verify excerpts against the text the fetch tool returned; the three existing runs were verified by re-fetching their cited public URLs (`scripts/verify-research.ts`, free GETs, results in `fixtures/research/verification.json` and recorded into the local database with `research:recordChecks`). Entailment (does the excerpt really support the statement?) is **not** machine-checked.
- **Policy v2**: see docs/QUALIFICATION_METHODOLOGY.md. The approval fingerprint includes the eligible-evidence key.

### Before and after (offline, `scripts/eval-research.ts`, `tests/research-regression.test.ts`)
| Org | v1 policy | v2 policy | Why |
|---|---|---|---|
| A1033 Advocate Health Enterprise ACO | coverage 100%, observed fit 64, "Potential fit" | coverage 65%, fit 65, range 42.5–77.5, "Research required" | 6 sourced facts → 2 eligible (PY2026 participant list; PY2024 shared-savings disclosure). Parent-system PTAC and comment-letter facts, one unverifiable excerpt, and the CMS-wide "MSSP saved $2.5B" fact do not count. Need and timing are unknown again |
| A2542 Baylor Scott & White Quality Alliance | coverage 75%, fit 72, "Potential fit" | coverage 50%, fit 70, range 35–85, "Research required" | 0 of 6 facts eligible: parent-system (Epic honor roll, AHRQ study, app news) or excerpt unverified |
| A4641 Mass General Brigham ACO | coverage **100%**, fit 66, "Potential fit" | coverage 50%, fit 70, range 35–85, "Research required" | the motivating bug: the research summary admitted missing MSSP-specific evidence while coverage showed 100%. 0 of 7 facts eligible (system or Medicaid-ACO attribution, or excerpt not verified) |

Caveat: for A2542 and A4641 several excerpts could not be checked because the cited pages could not be re-fetched (`page_not_retrieved`); they stay unscored until verified. The stored research records are unchanged.

## F2 Capability-matched opportunities
- `domain/opportunities/registry.ts`: versioned (`beacon-2026-12-10`) registry with eight capabilities, each tied to the public page(s) that name it. Sources (retrieved 2026-12-10): https://www.beaconhealth.ai/faq and https://www.beaconhealth.ai/team/forward-deployed-engineer-intern (a job listing, i.e. self-description). Annual wellness visits appear only on the job listing; prior authorization, fax filing and pre-charting only on the FAQ.
- Not claimed: data-warehouse or enterprise analytics, payer products, outcomes or ROI (the pages give none). The stated customer is independent primary care practices, so fit for an ACO buyer is labelled an inference on every card.
- `domain/opportunities/match.ts`: deterministic matching. Strength is evidence class: Supported (eligible research fact), Indicative (CMS-derived trigger), Context only (matching but ineligible evidence), otherwise no card. Cards list confirmed facts vs hypothetical needs, qualitative business value (no numbers), implementation considerations (from the FAQ: practice sets up EHR access; the customer team reviews exceptions), discovery questions and unknowns.
- Outreach prompt now names supported workflows from the matched cards, caps the body at about 150 words, and forbids unsupported product claims. The validator still rejects affiliation, contact data, links and unsupported dollar figures. No new draft was generated (budget rule); existing drafts are unchanged.

## F3 UI
Global navigation: Overview, Prospects, Shortlist, Research, Outreach, Data sources, Agent activity. Overview shows real counts only. Shortlist is a per-workspace table with an audited toggle (admin/analyst). Prospect profile: summary metrics, tabs Overview / Research / Opportunities / Outreach / Activity, progressive disclosure for field groups, parser metadata and participant names (searchable), clickable evidence references, single editor (no duplicated read-only draft), version history with timestamps, brief rendered as a formatted report with Markdown copy/download and print-to-PDF (browser print dialog). The workspace display name was updated in place (same workspace id) to remove the "(local verification)" suffix. The directory explains ranking vs observed fit vs coverage vs range, and procurement budget as unknown.

## F4 Agent observability
Run status, duration, model, searches/fetches, estimated (reservation) vs settled cost, findings kept and rejected with reasons, excerpt-verification outcomes, draft versions and approval/revocation events, and a per-organization re-evaluation card. Missing telemetry renders "not recorded", never zero (for example recorded fixture runs have no start time). Read models only; no second orchestration engine.

## F5 Medicare Advantage payer segment: DEFERRED
Not started. It needs inspection of the CMS contract and enrollment schemas and a separate payer policy, and the first four items consumed the available time before the interview. Nothing about payers is claimed anywhere. Recommended next step after the interview: inspect the CMS MA/Part D contract and monthly-enrollment data dictionaries before any code.

## Limitations and residuals
- Attribution is heuristic (name and program keywords); it can miss aliases and will be wrong on unusual naming. Excerpt verification checks presence, not meaning.
- Verification of the three existing runs used a one-time re-fetch; some pages were not retrievable.
- Capability matching is keyword-based over finding text.
- The three-run research cap is exhausted; no paid call was made in Block F.
- Print/PDF relies on the browser print dialog.
