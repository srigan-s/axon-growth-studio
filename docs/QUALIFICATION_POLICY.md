# Qualification policy (current: D34, D48, D49, D50)

Authoritative source in code: `domain/qualification/policy.ts` (weights and thresholds), `config.ts` (strategy and policy key), `evidence.ts` (research signals and freshness), `score.ts` (engine), `status.ts` (labels). Decisions: D34, D35, D48, D49, D50 in [DECISIONS.md](DECISIONS.md). **Every weight and threshold here is an uncalibrated product default. Beacon has not validated them, and they do not predict purchase, procurement or conversion.**

## Statuses
| Status | Score | Meaning |
|---|---|---|
| Strong | 100 | The dimension's strongest criterion is met by verified evidence |
| Moderate | 50 | A weaker criterion is met |
| Not met | 0 | Evidence shows the criterion fails (only reachable from CMS data, never from research) |
| Unknown | excluded | No qualifying evidence. Never treated as Not met |
| Disabled | excluded | Switched off in the strategy. Not the same as Unknown |

## Dimensions and defaults
| Dimension | Weight | Strong | Moderate | Not met | Evidence |
|---|---:|---|---|---|---|
| Operational need | 25 | Explicit operational burden at the ACO itself (staffing or capacity, quality or reporting pressure) | Same burden at a CMS-listed participant, a contract or risk change, or a verified administrative job posting (see below) | none | Research |
| Financial signals | 20 | Direct, dated (12 months) research evidence of the organization's own budget or investment | Positive PY2024 earned savings | Zero or negative PY2024 savings | CMS, research |
| Value-based care alignment | 20 | Two-sided risk (2026 Enhanced track, or PY2024 two-sided model) | One-sided risk | none | CMS |
| Adoption readiness | 15 | Documented technology adoption or operational automation | A modernization initiative, or participant technology adoption | none | Research |
| Scale | 10 | 15,000 or more PY2024 assigned beneficiaries | 5,000 to 14,999 | 1 to 4,999 | CMS |
| Timing | 10 | A recent (12 months) technology or new-initiative event at the ACO | A recent organizational event bearing indirectly on adoption | none | Research |

Participant legal-name counts are never site counts. PY2025 is not scored. Savings are never read as a software purchasing budget. A Basic-track ACO with no PY2024 risk model is Unknown on VBC.

## Fit, coverage and groups
- **Evidence coverage** = sum of the weights of dimensions with a known status.
- **Numerator** = sum of weight times score over those dimensions.
- **Observed fit** = numerator / coverage, rounded half up in integers (hidden below coverage 30).
- **Bounds:** lower = numerator / 100; upper = lower + (100 - coverage). Displayed, never used for ordering.
- **Groups:** *Priority* = fit 75 or more and coverage 70 or more; *Review* = fit below 75, coverage 70 or more; *Research required* = coverage below 70; *Historical only* = not on the current roster.
- **Ranking** (D35): CMS-complete accounts (financial, VBC and scale all known) first, then observed fit descending, coverage descending, ACO ID ascending. Evidence volume never raises rank.

All comparisons use integers (numerator against cutoff times coverage), so no floating-point rounding decides a group.

## Worked example
A fixture-backed Enhanced-track ACO with PY2024 earned savings and 15,000 or more beneficiaries, before any research:

| Dimension | Status | Weight x score |
|---|---|---:|
| Value-based care | Strong (100) | 20 x 100 = 2,000 |
| Scale | Strong (100) | 10 x 100 = 1,000 |
| Financial | Moderate (50) | 20 x 50 = 1,000 |
| Need, Readiness, Timing | Unknown | excluded |

Coverage 50, numerator 4,000, observed fit 4,000 / 50 = **80**, group **Research required** (coverage below 70). A high fit with half the evidence is exactly what the separation is for.

Add one verified, current administrative job posting (Need becomes Moderate, 25 x 50 = 1,250): coverage 75, numerator 5,250, fit 5,250 / 75 = 70, bounds 52.5 to 77.5, group **Review**. Coverage crossed 70 but fit is below 75.

If instead the research found an explicit staffing-capacity burden stated about the ACO (Need Strong, 2,500): numerator 6,500, fit 87, group **Priority**.

Sixty-one days after the posting, with no other evidence, evaluation returns to coverage 50 and fit 80. The posting remains visible in the research record as history.

## Research signals and eligibility
A research finding counts only if it is verified, attributed directly to the ACO or to a CMS-listed participant (never a parent company or unresolved), of medium or high confidence, and independent. Attribution rests on the cited source, not on the model (D51): the ACO name, its ID or a participant name must appear in a source URL or excerpt, that source's excerpt must itself be verified, and neither the model's statement nor the model-supplied source title can establish it. A statement that merely mentions the ACO, for example to say the evidence is not specific to it, does not make the finding direct. Each dimension accepts specific signals (`RESEARCH_RULES` in `evidence.ts`). The model's signal label is accepted only on such a finding and only if its topic matches. Verification proves the excerpt appears on the cited page; it does not prove the claim is true. A finding that meets no criterion leaves the dimension Unknown.

**Need requires a documented burden (D51).** Each finding carries an optional `evidenceNature` label. A Need fact with the signal `workforce_or_capacity` or `quality_performance_pressure` counts (Strong when direct, Moderate when participant) only if its label is `documented_need`: the source itself states an operational burden, reporting pressure or organizational need. A reported measure or performance gap (`reported_measure`), anything else (`other`) and an unlabelled new finding (`unspecified`) never reach Need; they remain eligible, shown facts and can still support context. The label can only demote. **Legacy evidence:** findings stored before the label existed have none and are scored under their original rules, so existing runs and approvals are not re-scored by this rule. Risk or contract changes, administrative hiring and the other dimensions are unchanged. The label is model-supplied: the policy removes the case where a model labels a measure as a burden while saying it is not, but cannot detect a model that mislabels a measure as a documented need.

**Administrative hiring (D49).** The signal `administrative_hiring` is Moderate Need only when the statement names a relevant front-office or referral role (receptionist, medical administrative assistant, referral coordinator, patient scheduling, patient access, care coordination support, prior authorization, patient outreach, medical records clerk and comparable), the date is a full day, the posting is not described as expired, closed or filled, and attribution is direct or participant. It is never Strong, never reaches another dimension, and several postings do not raise the status. It signals operational activity, not a confirmed problem, purchasing intent or financial capacity.

## Freshness (D50)
Time-bound evidence ages against the evaluation date (`asOf`), not the research date. Hiring: 0 to 60 whole days (one day ahead tolerated for time zones). Timing and financial research evidence: dated within 365 days. Need and readiness do not age. Scores refresh when read; there is no scheduler, and an open page does not expire by itself. See [ARCHITECTURE.md](ARCHITECTURE.md) section 5.

## Strategy and versioning
A workspace may switch dimensions off and set integer weights totaling exactly 100; nothing is redistributed automatically. Each save is a new immutable revision. The **policy key** is a hash of the semantics version (`m4.1-2026-12`), the signal-mapping version (`signals-v4`), and every dimension's enabled state and weight. It tags scores, discovery batches and reviews, and is part of the outreach evidence fingerprint, so a policy change makes existing approvals stale. The current default key is `d22ff8067063` (it was `8c24f6944e53` under `signals-v3`). The mapping version also covers the evidence eligibility rules behind it, so changing attribution or the Need rule requires a new version, and a new version makes earlier approvals stale once, by design (D51). The fingerprint also records the status of every dimension, so a change to any single dimension is detected even when the numerator and coverage are unchanged.

---

# Superseded: original v0.1 tier model (kept for history)
Replaced by the status model above (D34 on 2026-12-18, then D48). The MVP used tiers 0/25/50/75/100 under policy versions `mvp-2026-12-v1` and `-v2`. Nothing below describes the current engine.

Separate strategic fit from outreach readiness. All dimensions use deterministic tiers 0/25/50/75/100 or UNKNOWN; 0 only explicit negative, unknown is not zero. Highest supported tier wins unless contradictory evidence, in which case mark disputed/unknown pending review. Confirmed constraints override proxy signals. One observation cannot inflate a dimension via repetition. Weights sum to 100.

| Dimension | ACO | MA (provisional) | Practice (provisional) | Tier rule (0 / 25 / 50 / 75 / 100) |
|---|---:|---:|---:|---|
| Need | 25 | 25 | 30 | explicit no relevant need / weak general activity / relevant hiring / explicit public workflow initiative or pain / customer-confirmed pain |
| Financial capacity | 20 | 20 | 25 | confirmed no funds / documented financial constraint but some capacity / historical earned payments or funding proxy / explicit relevant investment plan / confirmed available budget for scope |
| VBC incentives | 20 | 20 | 10 | confirmed no relevant incentive / general quality focus / stated quality program / verified current applicable value-based program / verified program plus explicit relevant quality objective |
| Implementation readiness | 15 | 15 | 20 | confirmed no capacity / stated limitation with owner / verified IT or informatics owner / owner plus relevant implementation initiative / confirmed owner and capacity |
| Scale | 10 | 10 | 5 | explicit no deployable scope / one site / 2–5 verified sites / 6–20 sites / >20 sites; alternative population bins below |
| Timing | 10 | 10 | 10 | explicit not engaging now / relevant event 91–180d / relevant event 61–90d / relevant event ≤60d / explicit active evaluation or confirmed interest |

ACO assigned beneficiary fallback bins (provisional): 1–4,999=25; 5,000–14,999=50; 15,000–49,999=75; ≥50,000=100. MA enrollment fallback: 1–9,999=25; 10,000–49,999=50; 50,000–199,999=75; ≥200,000=100. Use verified current site count if available, else period-labelled population; no inference from participant count. Practice scale uses verified sites only. Never treat aggregate enrollment as reachable patients. Unknown if no supported tier. For timing, >180d is unknown unless current negative explicitly known; stale evidence still available as history.

Observed fit = sum(weight × tier)/sum(known weights). Coverage = sum(known weights). Compute using integer numerators, compare thresholds without rounding, display rounded score. Also show conservative full-weight lower bound = sum(weight × tier)/100; upper bound = lower + (100 − coverage). Rank within segment by lower bound descending, then coverage, then stable org ID. Do not compare segment scores as calibrated probabilities.

Disposition precedence: suppressed (policy) > explicit out-of-scope/disqualified > disputed critical evidence or coverage <70 => research required > confirmed budget/capacity constraint => nurture > missing finance or need => potential fit > fit ≥80 => priority for review > fit ≥60 => potential fit > nurture. Priority is not outreach authorization. Outreach readiness independently requires eligible disposition (priority or potential fit), supported current workflow signal, verified recipient identity/role for addressed draft, no suppression, valid approved catalog, no unresolved material contradiction. Unknown budget does not block a discovery-oriented draft for potential fit, but must be explicitly flagged and never claimed. Confirmed no budget now means nurture; no cold outreach through approved path unless policy revised by admin. Timing unknown: relationship/nurture suggestion, not urgency claim. Human reviewer can downgrade or request research; cannot override suppression or fabricate evidence. Policy activation admin-only; immutable versions; reassessment explicit.

## Review amendments (Phase 1A review, 2026-12-09)
These record explicit review requirements; numeric weights and tiers are unchanged and remain provisional (D02).
1. Signed financial results are preserved. Zero or negative `EarnSaveLoss` is not interpreted as a budget constraint, creates no Financial tier, and leaves that evidence unknown for the dimension unless another supported signal exists.
2. Funding totals and itemized spending are distinct quantities and are not added together.
3. Conflicting AIP indicators (roster flag, performance-year flag, spend-plan presence) are preserved with provenance; a conflict is surfaced for review, not silently resolved.
4. (Decision C, final review) AIP or PSS participation alone is funding context, not proof of an available software budget, and creates no Financial tier by itself. Verified infrastructure investment may support general readiness. Explicit technology investment may support more specific technology readiness. Confirmed available procurement budget is a distinct financial indicator (the only basis for the top Financial tier). Funding is never double counted across funding totals, itemized spend and the several AIP indicators. The meaning of the AIP/PSS `N/A` summary rows stays unclassified and is preserved. The existing wording "historical earned payments or funding proxy" at tier 50 is provisional; exact tiers are set in Phase 2.
5. (Decision B, final review) Baseline MSSP eligibility is separate from differentiating value-based care signals. Program participation establishes baseline eligibility and must not by itself differentiate organizations within the MSSP segment; the VBC tier text "verified current applicable value-based program" is therefore not satisfied by MSSP participation alone. Differentiating evidence: verified additional performance-based arrangements, population health investments, quality improvement initiatives, workflow-specific objectives, and recent expansion. Exact scoring rules are finalized in Phase 2.
6. (Decision A, final review) `N_AB` is the strategic scale headcount, used only for performance years with a verified definition: PY2024 initially, PY2025 preferred once its dictionary confirms the definition. Display the performance year beside every value. `N_AB_Year_PY` is preserved separately and is not used for scale bins. No cross-year comparison of beneficiary counts or any other field without a verified-equivalent definition.
7. Participant legal-name records are not verified unique practices or sites and must not feed site-count tiers.
8. Organizations marked `historical_only` are excluded from default ranking and cannot reach an outreach-eligible disposition from historical membership alone.

Example: need 75, finance 50, VBC 100, readiness unknown, scale 75, timing 75 gives numerator 6375, coverage 85, observed fit 75, lower 63.75, upper 78.75; potential fit. A high observed score with 25% coverage remains research required. All weights and cutoffs are prototype defaults awaiting feedback, not Beacon's criteria.

## MVP Block B implementation note (D27)
Deferred tiers and the coverage contradiction are resolved for the MVP as explicit, uncalibrated assumptions in docs/QUALIFICATION_METHODOLOGY.md. The policy text above is unchanged; this note records how it is applied.
