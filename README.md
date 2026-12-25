# Growth Studio

Account intelligence for healthcare growth teams: find the right ACOs, find the people who decide, and see who on your team can reach them.

An independent, Beacon-inspired prototype. It is not affiliated with, endorsed by or validated by Beacon Health, and it contains no patient data or Beacon internal material.

## The problem

Selling administrative automation to Medicare Shared Savings Program (MSSP) ACOs means answering three questions for each of 511 organizations: *Does this account plausibly need us? Who actually makes the decision? Is there a credible way in?* Generic lead lists answer none of them, and ad-hoc research is slow and hard to audit.

Intended users are a Beacon growth operator or founder, a forward-deployed engineer preparing a conversation, and a reviewer approving any outbound material. Nothing is sent automatically.

## What Growth Studio does

1. **Finds decision-makers.** For a chosen ACO it discovers leadership through a Sixtyfour adapter, then verifies each claim against first-party pages. Only verified, current evidence makes someone a decision-maker; everything else stays a labelled candidate.
2. **Shows supported warm introductions.** Beacon team members and intermediaries are entered manually, with evidence. The app ranks direct, one-intermediary and potential paths and states exactly why each path exists. It never infers a relationship.
3. **Prioritizes accounts deterministically.** Six predefined dimensions with adjustable weights and on/off controls score each ACO from CMS data and verified research. Observed fit is always shown next to evidence coverage, and unknown is never treated as zero.
4. **Researches with evidence.** A budget-capped Claude research run produces findings whose excerpts are independently verified. Administrative hiring is one recognized operational-need signal. The model proposes; deterministic rules decide.
5. **Keeps human context.** Account notes capture conversation observations and are labelled as unverified. They never touch scores or prompts.
6. **Drafts, never sends.** Outreach drafts need explicit human approval of an exact version. There is no email, CRM or LinkedIn automation.

| Prioritized accounts and strategy | Decision-makers and introduction paths (synthetic demo) |
|---|---|
| ![Strategy editor](docs/screenshots/v2-strategy-editor.png) | ![People and introductions demo](docs/screenshots/v2-people-introductions-demo.png) |

More: [dashboard](docs/screenshots/v2-overview-fixture.png), [account detail](docs/screenshots/03-organization-detail-A1001.png), [research](docs/screenshots/11-research-A1033.png). The people shown in the demo are fictional; screenshots come from the fixture preview, not a live workspace.

## Architecture at a glance

```mermaid
flowchart LR
  CMS[CMS public datasets] -->|SHA-256 pinned import| CONVEX
  UI[Next.js app + Clerk sign-in] -->|authenticated queries and mutations| CONVEX
  subgraph CONVEX[Convex backend: authorization, data, workflows]
    DOM[Pure domain logic<br/>qualification, eligibility, paths]
  end
  CONVEX -->|bounded research| CLAUDE[Claude API]
  CONVEX -->|budgeted discovery| SF[Sixtyfour]
  CONVEX -->|verification fetch| WEB[First-party web pages]
  MANUAL[Manual network entry] --> CONVEX
```

The domain logic in `domain/` is pure TypeScript with no database, network or clock, so scoring and path ranking are testable and reproducible. Convex enforces authorization on every function and owns orchestration. The full explanation, with the reasoning behind each decision, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Stack

TypeScript (strict), Next.js 16 and React 19, Convex (database, functions, Workflow and Workpool components), Clerk, Bun, Claude API, Vitest with convex-test, Playwright, Biome, gitleaks. Versions are pinned in `package.json`, `bun.lock` and `tools.lock.json`.

## Try it

**Fixture demo, no accounts or keys needed** (fictional people, recorded research, real CMS data, read-only):

Bash:

```bash
bun install --frozen-lockfile
GS_DEV_PREVIEW=1 bun run dev
```

PowerShell:

```powershell
bun install --frozen-lockfile
$env:GS_DEV_PREVIEW = "1"; bun run dev
```

Open <http://localhost:3000/dev-preview/demo>: the populated People & Introductions scenario (decision-makers with evidence, supported and potential introduction paths). `/dev-preview/overview` and `/dev-preview/prospects/A1033` show real CMS data with recorded research; those pages never show synthetic people. The preview exists only in development and returns 404 in production builds. It was verified from an isolated local clone with no `.env.local`, Convex data, Clerk keys or provider keys (see [docs/DEV_SETUP.md](docs/DEV_SETUP.md)); it has not been tested on a completely fresh machine.

**Signed-in local workspace** needs your own free Clerk development app and a local Convex backend. See [docs/DEV_SETUP.md](docs/DEV_SETUP.md).

**Verify** with `bun run gate` (lockfile, lint, typecheck, unit and backend tests, secret scan, production build, browser tests), or the individual scripts listed in DEV_SETUP.

## Integration status

| Area | Status |
|---|---|
| CMS roster, PY2024 results, participants | Implemented and tested; real 2026 roster of 511 ACOs imported locally |
| Qualification, strategy revisions, freshness | Implemented and tested |
| Claude research, verification, outreach drafts | Implemented and tested; exercised against the live Claude API during the MVP, with recorded results used for the fixture preview |
| Sixtyfour discovery | Adapter implemented and tested against fixtures. Two controlled, single-account live requests were completed successfully: one in an isolated local environment, and one in the primary local workspace under D52 on 2026-12-21 (see [docs/DEV_SETUP.md](docs/DEV_SETUP.md)). The provider key has since been removed, so the primary workspace is not configured for live discovery. Broader provider usage permissions and quality at scale are unvalidated. |
| Valley relationship data | Not configured. API and data availability are unconfirmed; manual entry is the fallback. |
| Clerk and local Convex | Working locally with real sign-in |
| Convex cloud deployment | Blocked: the Convex team is disabled on Convex's side. Nothing is deployed. |
| Introduction data in the demo | Synthetic. It is not Beacon's relationship intelligence. |

## Limitations worth knowing

- Weights, thresholds and statuses are uncalibrated product defaults. Beacon has not validated the scoring method, and nothing here predicts purchase or conversion.
- Model-supplied signal labels are accepted only alongside a verified excerpt; verification checks that the excerpt exists on the page, not that the claim is true.
- Deleting a person removes them from this workspace's tables. It does not reach backups, earlier free text or provider systems. This is not a privacy-compliance claim.
- Authenticated flows for the newest features remain to be verified by hand, and live provider use has been validated for single accounts only (two requests in total). See the status table in [docs/DEV_SETUP.md](docs/DEV_SETUP.md).

## Documentation

Start with [docs/README.md](docs/README.md), which lists every document and whether it is current, reference or historical. Key entries: [PRD](docs/PRD.md) (what and why), [ARCHITECTURE](docs/ARCHITECTURE.md) (how it works), [QUALIFICATION_POLICY](docs/QUALIFICATION_POLICY.md) (scoring rules), [DECISIONS](docs/DECISIONS.md) (decision log through D50), [DEV_SETUP](docs/DEV_SETUP.md) (setup and verification), [THREAT_MODEL](docs/THREAT_MODEL.md) and [DATA_LIFECYCLE](docs/DATA_LIFECYCLE.md).
