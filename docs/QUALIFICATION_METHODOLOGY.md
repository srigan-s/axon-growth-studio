# Qualification methodology (MVP Block B, policy version `mvp-2026-12-v1`)

> **Superseded.** This is the MVP methodology (policy `mvp-2026-12-v1`, tier model). The current rules are in [QUALIFICATION_POLICY.md](QUALIFICATION_POLICY.md) (D34, D48 to D50). Kept as the record of how the MVP scored.

Implements docs/QUALIFICATION_POLICY.md (ACO column) with decisions D23, D24, D25 and D27. **Every weight, tier value, bin and cutoff here is an explicit MVP assumption. None is empirically validated; none predicts purchase, procurement or conversion.** Scores are computed at read time from stored source cells by pure code in `domain/qualification/`, so the same stored evidence always yields the same score and breakdown.

## Evidence used
| Dataset | Period | Fields used | Status |
|---|---|---|---|
| MSSP ACO roster | 2026 | roster membership, `aim`, `adv_pay`, `pc_flex_agreement_status`, `aip`, `pss`, track | verified |
| Financial and quality results (corrected 2026-07-17) | PY2024 | `N_AB`, `EarnSaveLoss`, `Risk_Model`, `AIP`, `Met_QPS` (plus context fields stored) | dictionary VERIFIED; money unit USD is INFERRED |
| ACO participants | 2026 | `ACO_ID`, `Par_LBN` only (legal business names) | not practices or sites |
PY2025 is **not scored**: its dictionary is unverified and percent units changed (O1, O2). AIP/PSS spend-plan files are not imported (backlog). A `*` is stored as *suppressed*, `-` as *not applicable* (per column) or *unclassified*, blank as *missing*; none is ever read as zero.

## Dimensions (ACO weights from the policy)
| Dimension | Weight | Rule in this MVP | Unknown when |
|---|---|---|---|
| Need | 25 | no CMS evidence | always |
| Financial capacity | 20 | PY2024 `EarnSaveLoss` > 0 → **tier 50** ("historical earned payments") | zero, negative, suppressed, missing, no PY2024 record |
| Value-based care | 20 | verified MSSP participation alone → **tier 50** (baseline); plus ≥1 differentiating signal → **tier 75** | not on the current roster |
| Implementation readiness | 15 | no CMS evidence | always |
| Scale | 10 | PY2024 `N_AB`: 1–4,999 → 25; 5,000–14,999 → 50; 15,000–49,999 → 75; ≥50,000 → 100 | 0, suppressed, missing, no PY2024 record |
| Timing | 10 | no CMS evidence | always |
Differentiating VBC signals (each counted once, never inflating): PY2024 two-sided risk; AIM; Advance Payments; PC Flex; AIP; PSS participation. Tier 100 needs a verified quality objective, and financial tiers 75/100 need investment-plan or confirmed-budget evidence; CMS data cannot supply either, so they are unreachable by design.

## Arithmetic (integers; policy formulas)
- `coverage = Σ weights of known dimensions`; `numerator = Σ weight × tier`
- `observed fit = numerator ÷ coverage` (round half up), **shown only when coverage ≥ 30** (assumption A1)
- `lower bound = numerator ÷ 100` (unknown counted as 0); `upper bound = lower + (100 − coverage)` (unknown counted as 100)
- Ranking: lower bound (numerator) desc, then coverage desc, then ACO ID asc. `historical_only` organizations are not ranked (amendment 8).
- Disposition precedence (subset available now): historical only → coverage < 70 ⇒ **Research required** → … → observed fit ≥ 80 priority for review → ≥ 60 potential fit → else nurture. CMS-only coverage cannot exceed 50, so **every active organization is "Research required"**. This honestly resolves the policy's tension (it requires 70% coverage, but need/readiness/timing need research that is a later block); we did not lower the 70 threshold.

## Resolved contradictions and deferred tiers
- **Zero/negative EarnSaveLoss** → unknown, never a negative tier (amendment 1). The signed value is shown as evidence and may seed a discovery hypothesis.
- **Baseline vs differentiating VBC** (D24/amendment 5): MSSP participation is eligibility and gets a flat baseline tier; the policy's tier-75 text ("verified current applicable program") is not satisfied by MSSP alone.
- **AIP/PSS** (D25/amendment 4): funding context only. They are shown, never used for a financial tier. They do count as *differentiating program participation* for VBC (a stated program signal, not budget evidence).
- **Roster vs PY2024 AIP disagreement** (e.g. A5453): both values are preserved and flagged; neither is chosen.
- **Scale** (D23/amendment 6): PY2024 `N_AB` only, year shown beside the value, no cross-year comparison; aggregate assignment is not reachable patients. Participant records never feed scale (amendment 7).
- **Verified capacity vs procurement budget**: "Software procurement budget: Unknown — not in CMS data" is displayed for every organization.

## Workflow opportunities (hypotheses only)
Derived from verified facts, each with the evidence and a discovery question; they never change a score or disposition: quality-measure performance (PY2024 `Met_QPS` not met), financial performance analytics (two-sided risk with owed losses), participant-network coordination (≥100 legal-name records), infrastructure investment planning (AIP/PSS participation).

## Research-derived dimensions (Block C, assumption A8; policy v2 from Block F)
Need, implementation readiness and timing are unknown until a completed AI research run supplies **eligible evidence**. A fact is eligible only when all hold: (1) it is a `fact` finding of medium or high confidence; (2) it is attributed to the **target ACO** or a **CMS-listed participant** by the deterministic classifier in `domain/research/attribution.ts` (a model-supplied label may demote, never promote); (3) its supporting excerpt was **verified** in retrieved source content (`domain/research/verification.ts`; presence of the excerpt, not entailment of the statement). A URL that a search merely returned does not verify a claim.

Evidence shown but never scored: verified parent/affiliated organization (for example a health system), other programs of the same organization (Medicaid ACO, Medicare Advantage, commercial), payer and industry or regulatory context, unresolved attribution, unverified or unsupported excerpts, inferences and hypotheses.

| Dimension | Rule (applied to eligible facts of that topic) | Tier |
|---|---|---|
| Need | one eligible fact | 50 |
| Need | eligible facts from two or more independent source groups | 75 |
| Readiness | same rule | 50 / 75 |
| Timing | same rule, counting only facts dated within 12 months of the run | 50 / 75 |
| any | no eligible fact | unknown, never zero |

Independence groups: facts from the same publisher (second-level domain) or with near-duplicate wording (Jaccard ≥ 0.5 on tokens longer than three characters) form one group, so syndicated announcements do not corroborate each other. Tiers 0 and 100 are unreachable from public research; they are uncalibrated MVP assumptions.

Historical vs current: a finding dated older than 12 months (or undated) is labelled historical context and is not a current buying signal.

**Policy versions.** v1 (`mvp-2026-12-v1`) counted any sourced fact. v2 (`mvp-2026-12-v2`) is current. Stored research results are not rewritten; scores are recomputed from them at read time, and approvals made under different evidence show as stale. See docs/BLOCK_F.md for before/after results on A1033, A2542 and A4641.

Known limitation: a fetch that failed (paywall, bot block, PDF) is recorded as `page_not_retrieved`, which is treated as unverified. This is conservative: it can under-count real evidence.

## Reproducibility
Each result carries the policy version, per-dimension tier, rationale, and evidence references (dataset, period, column, displayed value). The organization page also lists each dataset's snapshot hash, parser version and row hash. `tests/qualification.test.ts` pins tier boundaries, unknown ≠ 0, bounds, ranking, determinism, the AIP conflict and the real A2811 example.

## Assumptions list
`MVP_ASSUMPTIONS` in `domain/qualification/policy.ts` (shown in the app under "Method and MVP assumptions").
