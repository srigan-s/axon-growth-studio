# Interview guide

> **MVP-era material.** It predates V2 (decision-maker discovery, introduction paths, configurable strategy, hiring signals, notes) and describes the MVP scoring and ranking (tiers, lower-bound ordering), which D34, D35 and D48 replaced. For the current demo procedure see [DEV_SETUP.md](DEV_SETUP.md).

Independent prototype, not affiliated with Beacon Health; nothing here was validated by Beacon. Each topic: what, why, alternatives, trade-offs, limits, production path. Facts below are from this repository; cost figures are from five live runs and are small-sample, not forecasts.

1. **Motivation**: an account-based workflow for healthcare ACO prospecting where every claim is traceable. Alternative: a generic lead list. Trade-off: narrow (MSSP only). Production: add payers, CRM.
2. **Architecture**: Next.js + Convex (queries/mutations enforce auth), pure domain modules (`domain/`) independent of UI, Convex Workflow for research orchestration (no second journal or retry engine, D22). Limit: local deployment only.
3. **CMS ingestion and identity**: hashed snapshots of the roster, PY2024 results and participants; organizations keyed by (workspace, "mssp", ACO ID) so renames keep identity; absent ACOs become historical-only. Import idempotent by `operationKey`.
4. **Qualification**: six weighted dimensions; unknown is never zero; coverage shown beside observed fit; ranking by conservative lower bound. All 511 are "research required" on CMS data alone (coverage tops at 50%). Limit: tiers uncalibrated.
5. **Strategy and discovery**: configurable criteria, pure deterministic selection, scale expressed as honest tiers over PY2024 assigned beneficiaries. Alternative: LLM ranking (rejected: cost, non-determinism, unverifiable). Heavy ties exist (many organizations share the same lower bound), so ties are broken by data (population, savings), not name.
6. **Exploration vs follow-up**: 70/30 default. Exploration excludes researched accounts to avoid a feedback loop where research raises scores and the same accounts return forever. Unfilled follow-up slots are redistributed and noted.
7. **Idempotency**: `requestKey` handles retries; `selectionKey` (strategy, policy, snapshots, review and research marks) decides whether a new batch is meaningful. OCC serializes the mutation, so concurrent calls leave one batch. Indexes are not unique constraints, so uniqueness is enforced in the mutation.
8. **Review**: append-only `accountReviews`, current `accountStates`. Reopen is explicit. Review never touches scores. Dismissal deletes nothing.
9. **Shortlist integration**: one writer (`applyDecision`); shortlist rows = Saved + Escalated; legacy rows count as Saved; no migration. Trade-off: removal still hard-deletes the shortlist row, history lives in reviews and audit events.
10. **Freshness**: 30-day constant, failed attempts never refresh. Limit: the 30 days is a proposed default.
11. **Research lookup correction**: the old workspace-wide newest-60-runs window could hide an organization's research; `researchSummaries` fixes it with an indexed lookup. Backfill exists (additive, idempotent, no paid call) and was deliberately not run: five runs total sit inside the compatibility window and every new run writes its summary row.
12. **Cost-aware research**: $5 limit, run cap raised 3 to 5 by the owner in Block I (stored limit and code constant both, clamped), ~$0.97 reserved per run, settled on completion; failed-but-billed or ambiguous failures settle at the full reservation. Observed settled cost per run $0.103-$0.194 (five runs). My pre-run estimate for the last two was $0.23, actual $0.375: small-sample extrapolation was 1.6x low, so say the reservation, not the estimate, is the guarantee. Outreach drafts $0.0066-$0.0076; reservation $0.09. Known residual: an outreach action killed mid-call leaves its reservation held until manually reconciled.
13. **Evidence attribution and verification**: facts carry subject attribution; excerpts are re-fetched and checked; only verified, ACO-attributed facts move scores. Verification shows excerpt presence, not truth.
14. **Capability matching**: Beacon's publicly stated workflows only; ACO fit is an inference.
15. **Convex Workflow and Workpool**: durable orchestration and concurrency are the platform's job; research runs once (`retry: false`) to avoid double spend.
16. **Duplicate-start protection**: 30-day guard in `beginRun`, `refresh` only after explicit paid confirmation; budget reservation and run cap are the hard stops. No queue or cancel exists (limit).
17. **Outreach/approval integrity**: approvals bind to a content fingerprint and go stale on edit.
18. **Authorization**: every query and mutation checks workspace membership and role; cross-workspace ids return NOT_FOUND.
19. **Overview regression**: Overview once exceeded Convex's 1-second query limit because enrichment was read per organization; now loaded once per query, with a test counting loads.
20. **Trade-offs and limits**: heuristic attribution, uncalibrated tiers, local-only deployment, no scheduling, CLI timing only (server time not isolated).
21. **Production scaling**: precomputed qualification tables, paginated candidate pools, scheduled discovery via Convex crons (UTC-only), per-user rate limits.
22. **Future scheduling**: not implemented; would reuse the same selectionKey semantics so reruns stay idempotent.
23. **Deferred**: Medicare Advantage, CRM, automated outreach, editable weights.
24. **Block I result and honesty**: two live runs on newly discovered accounts moved one account's coverage 50 to 60 and the other not at all. That is the point: the system refuses to raise evidence it cannot verify (a Business Wire release was unretrievable; testimony naming "PBACO" was left unresolved by attribution). Be ready to say this is a conservative policy, and that attribution leniency is a tuning question, not a shortcut to take.
25. **Defect found by the final run**: the draft generator fed the model ineligible findings. Fixed to eligible-only with a test. Good example of validating the last mile, not only the scoring.
26. **Proposed vs built**: built is manually triggered deterministic discovery and user-authorized research. Scheduled discovery, recurring research and real-time external monitoring are production proposals.
27. **If asked about Beacon fit**: Referral management is "indicative" (CMS-based, no organization-specific confirmation). Beacon's stated customers are independent primary care practices; ACO fit is an inference.
