# Documentation map

If two documents disagree, the higher tier wins, and a conflict should be reported rather than silently resolved. Source code, schema and tests are the final authority on what is implemented.

## Tier 1: engineering rules
| Document | Purpose |
|---|---|
| [../CLAUDE.md](../CLAUDE.md) | Engineering, security, design and process rules for contributors and coding assistants |

## Tier 2: current product and design (read these first)
| Document | Purpose |
|---|---|
| [PRD.md](PRD.md) | What is built and why: stakeholder requests, our decisions, implemented vs deferred vs external |
| [ARCHITECTURE.md](ARCHITECTURE.md) | As-built system: boundaries, data, scoring, research, discovery, network paths, security, trade-offs |
| [QUALIFICATION_POLICY.md](QUALIFICATION_POLICY.md) | Current scoring rules (D34, D48 to D50) with worked examples |
| [DECISIONS.md](DECISIONS.md) | Decision log A01 to D50, including which decisions are superseded |
| [DEV_SETUP.md](DEV_SETUP.md) | Setup per operating mode, demo procedure, verification commands, verified-vs-unverified table |
| [THREAT_MODEL.md](THREAT_MODEL.md), [DATA_LIFECYCLE.md](DATA_LIFECYCLE.md) | Security controls; deletion and suppression, with limits |
| [MVP_BACKLOG.md](MVP_BACKLOG.md) | Deferred and deliberately unbuilt work, through V2 |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | UI baseline |

## Tier 3: approved V2 scope and plan
| Document | Purpose |
|---|---|
| [V2_SPEC.md](V2_SPEC.md) | Approved V2 product scope and priorities (frozen) |
| [V2_IMPLEMENTATION_PLAN.md](V2_IMPLEMENTATION_PLAN.md) | Technical contracts, milestones and as-built notes per milestone. Planning text can differ from the build; the "as built" sections and DECISIONS win |

## Tier 4: reference for the baseline
| Document | Purpose |
|---|---|
| [DATA_SOURCES.md](DATA_SOURCES.md) | CMS datasets, field mappings, source status |
| [DEMO.md](DEMO.md) | V2 demo walkthrough (top); the MVP walkthrough below it is superseded |
| [INTERVIEW_GUIDE.md](INTERVIEW_GUIDE.md), [DEMO_EVIDENCE.md](DEMO_EVIDENCE.md) | MVP-era material and recorded evidence |
| [LIVE_VALIDATION_SETUP.md](LIVE_VALIDATION_SETUP.md) | Owner checklist for the cloud project and live provider validation (not yet run) |
| [EVALUATION.md](EVALUATION.md) | Evaluation plan (proposed targets; no evaluation has been run) |

## Historical (kept for the record, superseded)
| Document | Superseded by |
|---|---|
| [TECHNICAL_SPEC.md](TECHNICAL_SPEC.md), [API_CONTRACTS.md](API_CONTRACTS.md) | ARCHITECTURE.md; each opens with an as-built comparison |
| [QUALIFICATION_METHODOLOGY.md](QUALIFICATION_METHODOLOGY.md), [SIGNAL_REGISTRY.md](SIGNAL_REGISTRY.md) | QUALIFICATION_POLICY.md |
| [BUILD_PLAN.md](BUILD_PLAN.md) | V2_IMPLEMENTATION_PLAN.md |
| [BLOCK_F.md](BLOCK_F.md), [BLOCK_G.md](BLOCK_G.md), [BLOCK_H.md](BLOCK_H.md), [BLOCK_I.md](BLOCK_I.md), [BLOCK_L.md](BLOCK_L.md), [BLOCK_M.md](BLOCK_M.md), [OVERNIGHT_PROGRESS.md](OVERNIGHT_PROGRESS.md), [REMEDIATION_N1.md](REMEDIATION_N1.md) | MVP build logs; behavior described there may have changed |

Screenshots are in `screenshots/` (`v2-*` are V2 fixture-preview captures; the rest are MVP). `design-references/` holds the original visual references.
