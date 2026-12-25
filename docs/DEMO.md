# Interview demo walkthrough (V2, about 6 minutes)

Independent prototype, not affiliated with Beacon Health. Nothing is sent to anyone.

**What is real and what is not.** Account data (511 MSSP ACOs, PY2024 results, participants) is genuine public CMS data. Research summaries on the MVP demo accounts are recorded AI research with checked sources. The people and relationships on `/dev-preview/demo` are a **synthetic scenario**: invented, labelled, and never mixed with real accounts. Everything runs **locally**. **Not connected:** Sixtyfour has had no live call through the app and its usage terms are unresolved; Valley is not configured; there is no hosted deployment (the Convex team is disabled). Introduction data in the real workspace is entered by hand.

| Time | Show | Say (tied to what Obinna asked for) |
|---|---|---|
| 0:00 | `/overview` and `/prospects` (signed in, or the fixture preview) | The ACO list is real CMS data, ranked with fit shown beside how much evidence exists. Unknown is never scored as zero. Kept simple on purpose, given the small number of ACOs. |
| 1:00 | `/discovery` > **Edit strategy** | Predetermined signals, adjustable emphasis: six dimensions with weights and on/off switches. Disable one and the weights must be rebalanced by hand. Defaults are mine, uncalibrated, and meant for your input. More granular configuration can come later. |
| 2:00 | `/prospects/A1033`: qualification by dimension | Every score is explainable: status per dimension, evidence behind it, and what is still unknown. Administrative hiring is one supporting signal, Moderate at most, because it is not universally meaningful. |
| 3:00 | **Account notes** on the same page | Nuanced context from your team. Clearly manual and unverified, and it never changes a score. |
| 3:45 | `/dev-preview/demo` (synthetic) | Decision-makers: shown as leaders only when first-party evidence supports it; the rest stay candidates. Introductions: direct, through one person, and potential; open **View evidence** on one. Potential paths are associations, not relationships, and rank last. Warm introductions are where Beacon has had success, so ties are evidence-backed and never inferred. |
| 5:00 | **Opportunities** tab | Mapping to Beacon's public capabilities as conversation starters. Its accuracy needs your verification. |
| 5:30 | Status and ask | Working locally: scoring, notes, research, drafts, the synthetic scenario. Needs access: wider Sixtyfour use (the integration passed one controlled single-account live test in an isolated local environment; this demo workspace is not configured for live discovery) and any relationship source such as Valley (manual entry is the fallback). Questions: which signals matter most, and what relationship data does Beacon have? The repository is the handoff; start with the README. |

Do not claim Beacon validated the scoring, do not call the demo people real, and do not run paid research or discovery live.

---

# MVP-era demo walkthrough (about 8 minutes, superseded)

> **MVP-era material.** It predates V2 (decision-maker discovery, introduction paths, configurable strategy, hiring signals, notes) and describes the MVP scoring and ranking (tiers, lower-bound ordering), which D34, D35 and D48 replaced. The current V2 walkthrough is at the top of this file; setup is in [DEV_SETUP.md](DEV_SETUP.md).

Independent prototype, not affiliated with Beacon Health. Everything shown comes from public CMS data and recorded live AI research. No emails or messages are ever sent.

**Start:** `bunx convex dev` (terminal 1), `bun run dev` (terminal 2), sign in at http://localhost:3000. Offline alternative with no sign-in: `GS_DEV_PREVIEW=1 bun run dev`, open http://localhost:3000/dev-preview/overview (the three recorded runs below replay read-only).

**Demo prospects** (chosen because they are well-known systems with abundant public material, so research had real sources to find; not because they scored highest, since every active ACO is "Research required" on CMS data alone):
1. **A1033 Advocate Health Enterprise ACO**: multi-system ACO; sourced facts about value-based-care complexity across legacy systems; hypotheses about cross-practice quality workflow.
2. **A2542 Baylor Scott & White Quality Alliance**: mature Epic and analytics stack; preparing for two-sided risk; shows "complement, don't replace" positioning.
3. **A4641 Mass General Brigham ACO**: strongest need evidence (fragmented warehouses, clinician distrust of quality measures) but also strong internal analytics, so it shows honest "buyer may build" caution and an ACO-scope caveat.

**Flow**
1. *Directory*: sort by observed fit; filters; every score has a coverage bar. Open A1033.
2. *Qualification*: score breakdown, "why", financial and VBC indicators, citations with hashes. Point at Need/Readiness/Timing: unknown before research.
3. *Research tab*: recorded live run label, cost ($0.105), searches used. Verified facts vs supported inferences vs hypotheses vs known unknowns, each fact with a clickable source and date. Buying signals are the dated subset.
4. *Effect on the score*: Need/Readiness/Timing now known by fixed rules from verified facts; the model supplies no number. Say plainly: this is uncalibrated MVP policy (A8).
5. *Workflow opportunities*: "supported by cited findings" vs "discovery hypothesis", each with a discovery question.
6. *Outreach tab*: draft with placeholders, validation rules, discovery questions, approval state, and the Markdown brief (copy or download).
7. *Live app only*: Run research (paid confirmation, budget and run cap shown), edit draft, approve, then edit again and watch the approval go stale.

**Block F additions (see docs/BLOCK_F.md)**
- *Overview* (landing page): real counts, pending approvals, next actions. No pipeline or conversion numbers exist.
- *Research tab*: each fact now shows who it is about (direct, participant, parent, industry, unresolved), whether its excerpt was verified in the source, and "Counts toward the score" vs "Does not count: …". Mass General Brigham is the best story: the earlier policy showed 100% coverage "Potential fit"; policy v2 shows 50% "Research required" because none of its facts were about the MSSP ACO itself or verified.
- *Opportunities tab*: capability-matched cards (Beacon's publicly stated workflows only), evidence strength, confirmed vs hypothetical, discovery questions, registry sources with retrieval dates. Say plainly: Beacon's stated customers are independent primary care practices, so ACO fit is an inference.
- *Activity tab and Agent activity page*: run duration, searches, estimated vs settled cost, rejected findings, verification outcomes, draft versions and approvals. "Not recorded" means telemetry was never captured, not zero.
- *Outreach tab*: brief renders as a report; Markdown source, copy, download and print to PDF.

**Be upfront about:** attribution is a deterministic heuristic and verification checks that an excerpt is present in the page, not that it proves the claim; some cited pages could not be re-fetched, so their facts stay unscored; tiers are uncalibrated; the run cap (now 5) and $5 limits are deliberate guardrails; the payer segment (F5) is not built.

**Block G additions (see docs/BLOCK_G.md)**
- Lead with **A1033 Advocate** (backup A4641 Mass General Brigham). Say up front that Need and Timing are Unknown for A1033 and what research would resolve them.
- Prospects: the sort control offers "Evidence-aware rank" (default, ranks by the conservative lower bound) and "Observed fit"; the line under the toolbar explains the difference.
- Organization page: summary ring and four metrics, six dimensions with unknown shown as hatched "Unknown", "Basis and source fields" to expand provenance on demand, one caveat about budget stated once under Account context.
- Evidence: open any finding to see the drawer (source, excerpt, the five separate checks, why it is or is not eligible). Point out the drawer says an excerpt being present does not prove the claim.
- Agent activity: expand a run for model, searches, settled cost and checks; "Not recorded" is not zero.
- Screenshots: `docs/screenshots/g/` (desktop 1440x900 and mobile 390x844), regenerated with `bun run scripts/screenshots-g.ts`.

**Block H: discovery-to-engagement walkthrough (about 3 minutes; see docs/BLOCK_H.md)**
1. **Discovery** (nav, between Overview and Prospects). Read the strategy card: established value-based care organizations, 15,000+ assigned beneficiaries (PY2024), earned savings, differentiated VBC, 10 per batch, 70/30. Say: "selection is rule-based and costs nothing".
2. The latest batch lists 10 accounts. Expand a row's chevron: facts-only rationale (population, earned savings, differentiated VBC) and the unknowns (need, readiness, timing). Point out these are CMS facts, not buying signals.
3. **Escalate** an account (it joins the Shortlist, no research starts). Show it under Escalated and on Shortlist. Dismiss another with a reason from the overflow menu; reopen it.
4. Open the escalated account. "Research" asks for paid confirmation with budget and run cap. **Ready now:** everything above. **Needs authorized research:** need, readiness and timing evidence. Real runs are now 5/5 (cap raised from 3 in Block I and fully used), so the button is disabled with the reason. That is a deliberate guardrail to show.
5. Fall back to recorded research if live is unavailable: **A1033 Advocate** (researched backup) and **A4641 Mass General Brigham** (conservative-evidence rejection example, see Block F).
- Longer technical version: strategy hash and request idempotency, `applyDecision` as the single shortlist writer, `researchSummaries` replacing the 60-run window, enrichment loaded once.
- Offline preview: `GS_DEV_PREVIEW=1 bun run dev`, open `/dev-preview/discovery` (in-memory, not saved).

**Block I: final demo (real results, see docs/BLOCK_I.md)**
- **Real strategy and batch:** established VBC, 15,000+ assigned beneficiaries (PY2024), earned savings, differentiated VBC; 10 per batch, 70/30; 7 exploration plus 3 redistributed follow-up slots; no AI cost.
- **Newly researched from that batch:** **A1001 PBACO Holding, LLC** (28 s, $0.194; coverage 50 to 60, fit 70 to 67, Timing becomes known, Need and Readiness stay Unknown) and **A4604 Caravan Collaborative Pathways** (16 s, $0.181; no change: one eligible fact, evidence is about the sponsor). Total spend $0.75 of $5.00; draft cost $0.0066.
- **Primary demo account: A1001.** Strongest capability match is Referral management, labelled *indicative*, not confirmed; AWV, quality gap closure and transitions are *context only*. The honest story: research found a likely existing AWV/post-discharge vendor (Zynix AI, April 2026) that could not be machine-verified, strong reported quality results and no stated pain point, so the draft asks a discovery question instead of asserting a need.
- **Backup with recorded research: A1033 Advocate Health Enterprise ACO** (then A4641 Mass General Brigham for the "buyer may build" story).
- **Three-minute path:** (1) Discovery: read the strategy sentence and "No AI cost", expand the A1001 row. (2) Open A1001: summary ring, hatched Unknown dimensions, the note that research may not resolve every dimension. (3) Research tab: 9 findings, 2 count, open the drawer on an excluded finding (Zynix: page could not be retrieved) and an eligible one. (4) Opportunities: capability cards and strength labels. (5) Outreach tab: draft v1, placeholders, hedged language, approval state "none". Approve it only if you want to show the approval and stale-on-edit behavior. (6) Agent activity: run cost, duration, 5/5 runs, remaining $4.25.
- **Fallback without live model execution:** everything above is stored; no model call is needed to navigate, filter, review, escalate or read research. Offline with no sign-in: `GS_DEV_PREVIEW=1 bun run dev`, `/dev-preview/discovery` (fixtures, not the real batch).
- **Say plainly:** the product supports manually triggered deterministic discovery and user-authorized research. Scheduled discovery, recurring research and real-time external monitoring are proposed production extensions, not built.
- **Limits to state:** ACO fit for Beacon is an inference; attribution is heuristic and left PBACO's own testimony "unresolved"; verification checks excerpt presence, and some sites block retrieval; tiers are uncalibrated; two accounts is a small sample.
