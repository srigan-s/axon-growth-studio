# Signal registry v0.1 (proposed operational defaults)

> **Superseded proposal (v0.1).** The signals actually implemented are the research signal types in `domain/research/types.ts` and their single mapping in `domain/qualification/evidence.ts`, described in [QUALIFICATION_POLICY.md](QUALIFICATION_POLICY.md). Several registry entries here (for example registry IDs N2 and F2 tiers) were replaced by D25, D34 and D49.

Signal is an interpretation of one or more verified observations, not a fact itself. Evidence status: candidate, supported, disputed, rejected, superseded. Only supported, current, organization-matched evidence contributes. Official source for structured program fact; primary organization source preferred for announcements; third-party report requires reviewer confirmation. Model proposes; code validates identifiers, excerpts and dates; semantic support needs review for web-derived scoring evidence. Unknown never inferred negative.

| ID | Dimension | Evidence condition | Interpretation / limit | Workflow |
|---|---|---|---|---|
| V1 | VBC | Current MSSP participation / MA contract | Incentive alignment, not purchase intent. **Baseline eligibility** shared by every MSSP prospect; it qualifies the universe and must not by itself differentiate prospects (Decision B; see QUALIFICATION_POLICY review amendments) | care gaps, transition |
| V2 | VBC | Differentiating VBC evidence: verified additional performance-based arrangement, population health investment, quality improvement initiative, workflow-specific objective, or recent expansion | Documented objective, not missed care; exact scoring rules in Phase 2 | care gaps, transition |
| N1 | Need | Current explicit workflow bottleneck or customer-confirmed pain | Strong need only for named workflow | mapped workflow |
| N2 | Need | Dated relevant hiring or operational expansion | Investment in function, not understaffing | role mapping below |
| F1 | Finance | Historical positive earned shared savings | Historical capacity proxy only. Signed results are preserved; zero or negative results create no Financial tier and are never treated as proof of a budget constraint | none |
| F2 | Finance | Documented AIP/prepaid spending plan | Funding context only (Decision C): AIP/PSS participation alone is not proof of available software budget. Verified infrastructure investment supports general readiness; explicit technology investment supports more specific technology readiness; neither is verified purchasing intent. Funding totals, itemized spending and the several AIP indicators are never double counted; `N/A` summary-row semantics unclassified. Confirmed budget is F4, a distinct indicator | none |
| F3 | Finance | Public technology investment or funding announcement | Proxy; verify restrictions | none |
| F4 | Finance | Customer confirms available budget and purchasing scope | Confirmed budget only as dated, attributable note | none |
| R1 | Readiness | Current IT/informatics owner or existing technology initiative | Proxy for bandwidth | none |
| R2 | Readiness | Customer confirms owner and implementation capacity | Confirmed readiness, not EHR permission | none |
| S1 | Scale | Period-specific assigned beneficiary or MA enrollment count | Scale proxy, not total patients or revenue. Decision A: `N_AB` (assigned beneficiaries, headcount) is the strategic scale field for performance years with a verified definition: PY2024 now, PY2025 preferred once confirmed. Show the performance year. `N_AB_Year_PY` (person-years) is preserved separately and not used for bins. No unverified cross-year comparison | none |
| S2 | Scale | Verified multi-practice network or centralized operations | Expansion hypothesis | none |
| T1 | Timing | Dated relevant new initiative, contract, acquisition, funding or hire | Timely reason to research, not purchase intent | mapped only if specific |
| X1 | Counterevidence | Explicit budget freeze, no capacity, mismatch, opt-out | Flag with scope/date; suppression independent | none |

Proposed freshness: event ≤90 days for timing; dated hiring ≤60 days and still open if verifiable; leadership/contact verified ≤90 days; current program roster from latest validated release; historical financial measures display year and never imply current budget; customer confirmations expire after 90 days or on contradictory update. Undated evidence supports context only, not timing. One event can support different dimensions only when each distinct interpretation is justified; within a dimension take highest applicable tier, no repeated-source additive boost.

## Capability matching (catalog v1)
Public reference: https://www.beaconhealth.ai/demo and https://www.beaconhealth.ai/ . All matches are conversation hypotheses, not clinical recommendations or promises.
| Capability | Strong signal | Weak/contextual signal | Discovery question |
|---|---|---|---|
| Quality gap closure | Explicit screening/quality workflow need | VBC + care coordinator hiring | How are eligible care gaps identified and reviewed? |
| Fax filing | Explicit document filing workload | Records specialist hiring | What document volume and classification exceptions exist? |
| Risk adjustment coding | Explicit applicable documentation workflow | Coding specialist hiring | Which contracts and review requirements apply? |
| Pre-charting | Explicit manual chart prep need | Relevant medical assistant hiring | How much staff time goes into visit preparation? |
| Transition of care | Explicit follow-up coordination need | Transition care nurse hiring | How are discharge follow-ups assigned and tracked? |
| Prior authorization | Explicit authorization workload | Prior auth staff hiring | Which steps and exceptions create the most work? |

Ranking: strong direct evidence=2, contextual role/initiative=1, no relevant evidence=0; omit zero from recommendations; tie by stable catalog ID; show linked evidence and uncertainty. VBC alone can suggest exploring care gaps/transition at tier 1, not assert need. No numerical ROI without customer-provided assumptions. Catalog claims versioned and manually maintained; no model-generated capabilities.
