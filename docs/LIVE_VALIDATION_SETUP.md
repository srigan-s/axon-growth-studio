# Owner setup: Convex cloud dev project and live validation

Everything marked **YOU** needs your account, your terminal or your decision. Nothing here has been run. (Separately, a one-request live validation of the provider integration was completed on a local backend on 2026-12-21; see "Live integration validation" in [DEV_SETUP.md](DEV_SETUP.md). The cloud project and the steps below have not been run.) Never paste secret values into chat, issues or commits.

Verified against this repository and the installed Convex CLI 1.51.2 (`--help` output): `convex dev --configure new|existing --team --project --dev-deployment local|cloud`, `convex dev --once`, `convex env set NAME` (omit the value to be prompted, or pipe it in), `convex env list --names-only`, `convex deployment create`, `convex login`, `convex run`. Not verified (needs your accounts): a real Clerk sign-in against a cloud deployment, the Clerk token carrying a verified email, the cloud push itself.

## What the repository requires
- `convex/auth.config.ts`: one provider, domain from the deployment variable `CLERK_JWT_ISSUER_DOMAIN`, `applicationID: "convex"`. If the variable is unset, no provider exists and every signed-in call is refused (fails closed).
- `app/_components/ConvexClientProvider.tsx`: `ConvexProviderWithClerk`, so the browser sends Clerk's `convex` JWT. This is the template Clerk's Convex integration creates, with audience `convex`.
- `convex/convex.config.ts`: two Workflow component instances (`workflow`, `leadershipWorkflow`). They are registered by the push, nothing to configure.
- `.env.local` (git-ignored by `.env.*`): `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`. Today `CONVEX_DEPLOYMENT` is an `anonymous:` local deployment on 127.0.0.1.
- Deployment variables (set on Convex, not in `.env.local`): `CLERK_JWT_ISSUER_DOMAIN`, `BOOTSTRAP_ADMIN_EMAIL`, later `SIXTYFOUR_API_KEY`. `ANTHROPIC_API_KEY` only if you also want MVP research on the new project.

## Part A: create the cloud dev project (no provider key, no live calls)
1. **YOU** back up the local pointer: copy `.env.local` to a file outside the repo. The `.convex/` folder keeps the old local data; do not delete it.
2. **YOU** `bunx convex login` (opens a browser).
3. **YOU** `bunx convex dev --configure new --dev-deployment cloud --team <team_slug> --project <project_name>`. It creates a cloud dev deployment and rewrites `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` in `.env.local`. Add `--once` to push the code and stop. Expect it to stop at the auth-config check if the issuer is not set yet (this is the documented behaviour in docs/DEV_SETUP.md); that is normal.
4. **YOU** Reuse the existing Clerk development application. No change in Clerk is needed (the Convex integration and the Frontend API URL already exist). Confirm in the Clerk dashboard that Integrations, Convex is active, and copy the Frontend API URL.
5. **YOU** In your own terminal:
   - `bunx convex env set CLERK_JWT_ISSUER_DOMAIN https://<frontend-api-url>`
   - `bunx convex env set BOOTSTRAP_ADMIN_EMAIL <the email you sign in with>`
   - check with `bunx convex env list --names-only` (names only, no values).
6. **YOU** `bunx convex dev --once` again. This pushes the schema (including the new `edgeKey` index, `name_target` suppression kind and all M2 to M3.3 functions) and the two Workflow components. The cloud project is empty, so nothing needs migrating.
7. **YOU** `bunx convex dev` in one terminal and `bun run dev` in another; open http://localhost:3000, sign in with the bootstrap email, create the workspace.
8. **YOU** Data sources: import the roster, PY2024 results and participants (admin). They come from pinned CMS URLs with SHA-256 checks. The local MVP research runs and drafts do not move to the cloud project.

**Authorization needed from you before I do anything here:** I will not run login, configure, push or env commands. If you want me to run steps 6 and 7 for you after you complete 1 to 5, say so; it is a dev-only push.

## Part B: signed-in smoke tests with no provider (synthetic only)
On a `SYN-` account: load the synthetic scenario (admin), check ranked paths, evidence drawer, that analysts cannot add members or record strong ties, and that Delete… on a synthetic person works. Create one real manual Beacon member and one manual connection with obviously test names only if you accept storing them; delete them afterwards with Delete…. Preview and tests already cover these on fixtures; this proves the real Clerk and Convex path.

## Part C: live validation (blocked until you resolve provider permissions)
Do not start until the provider-usage items in docs/DATA_LIFECYCLE.md are answered (live provider calls stay blocked until then): Sixtyfour retention, whether Beacon staff count as your own customers, terms for LinkedIn-derived data, and whether hashed keys satisfy an erasure notice. This stores real provider data in Convex cloud.

Accounts, one at a time: **A1033, then A4604, then A1001** (A1001 PBACO Holding is the MVP's demo account).

Steps, each **YOU**:
1. Budget stays 0 (live disabled). Confirm the account page says live discovery is not enabled.
2. Set the budget: `bunx convex run leadership:setBudgetLimit '{"workspaceId":"<id>","limitTenths":15}'` (get the id from `bunx convex data workspaces`).
3. Set the key without printing it: `bunx convex env set SIXTYFOUR_API_KEY` and paste when prompted.
4. In the app, as analyst or admin, Find decision-makers on A1033 only. Read the confirm text, confirm once. Check: run status, people and evidence, the ledger (`bunx convex data providerBudgets`), and the provider dashboard balance.
5. Stop if the charge is not about 0.3 credits, an auth error appears, or anything is unclear. Only then A4604, then A1001.
6. Review evidence as a reviewer; try Delete… on one discovered person and confirm a re-run (after the 30-day reuse window or with Refresh) does not bring them back. That is the point of M3.3.
7. Afterwards remove the key (`bunx convex env remove SIXTYFOUR_API_KEY`) unless you continue.

## Budget: three different numbers
- **Feasibility spend:** the earlier feasibility experiment consumed credits outside the app (amount in the owner's records, not published here). The app's ledger (`providerBudgets`) cannot see it and a new cloud project starts at spent 0.
- **Application budget:** `providerBudgets.limitTenths` for this deployment. Initial value 15 tenths (1.5 credits). It is the most the app will reserve and spend in that deployment, whatever the provider balance.
- **Overall project allowance:** D41 sets 100 tenths (10.0 credits) "for the whole V2 effort", decided by the owner (2026-12-19) to include the earlier feasibility spend. The app cannot enforce this overall cap, only the per-deployment limit; the provider dashboard balance is the source of truth. Remaining budget is not authorization for any additional call: only A1033, A4604 and A1001, individually, are authorized, and only after provider permissions are resolved.

Admission rule (`domain/people/credits.ts`): a run starts only if spent + reserved + 0.5 is within the limit; each run settles at the reported charge (expected 0.3), and refusals or unclear outcomes settle at the full 0.5. So **a limit of 15 does not stop at three accounts**: after three normal runs spent is 0.9 and a fourth is still admitted (0.9 + 0.5 is within 1.5). Three accounts is a procedure you follow. The owner kept 15 tenths as the initial limit (an 11 would stop at three runs at the expected price but leaves less room for a retry).

## Known external blocker: Convex cloud project (2026-12-19)
Creating the cloud project failed with `InvalidProjectCreation: Project cannot be created or modified while your team is Disabled`. The Convex team is disabled on Convex's side; the reason is visible only in its dashboard (billing, verification or a limit) and was not worked around. Authenticated validation ran against the existing local anonymous deployment instead (schema and both Workflow components pushed locally, real Clerk sign-in, provider budget 0, `SIXTYFOUR_API_KEY` unset, Valley `not_configured`). A cloud deployment, and the Workflow concurrency of 2 on a cloud backend, remain unvalidated until the team is active.
