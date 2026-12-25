# Data lifecycle: deleting a person (M3.3)

Scope is one operation, `lifecycle.deleteProfessional`. There is no retention scheduler, privacy dashboard or bulk purge.

## What the operation does
Admin only, workspace scoped, one transaction (all or nothing). For one professional it deletes:
- the professional row (name, profile link, profile key);
- their affiliations and every evidence claim under them (source excerpts, reviewer notes, source links);
- every network edge that touches them, active or ended, in either direction;
- any `identityConflictOf` pointer another person holds to them (cleared, so nothing dangles; the other person is kept).

It keeps only:
- SHA-256 suppression keys: the profile key, the name with each employer, the name with each target ACO, and a name-only key marked keyed or unkeyed (whether the person had a profile link). A later provider result that matches the first three is rejected at the persistence boundary, including a result already in flight when the delete ran. The name-only keys are used only to screen manual entry, never discovery.
- one audit event: actor, deleted row id, reason code and counts. No name, link or evidence text.

Synthetic people are deleted without keeping suppression keys (they are fictional).

## Guarantees (each covered by `convex/lifecycle.test.ts`)
- Non-admins are refused; a person in another workspace is NOT_FOUND and nothing changes in either workspace.
- No orphans: no affiliation, claim or edge refers to a deleted row; unrelated people, edges and affiliations at the same ACO are untouched.
- Idempotent: deleting again succeeds with `deleted: false`, adds no key and no audit event.
- Refused whole, not half done, if a person has more than 2,000 dependent rows of one kind.
- Rediscovery is blocked by profile link, by name and employer, and by name at the same ACO under other employer text. A result in flight at the time of the delete is rejected. A delete racing a persisting result leaves no recreated or half-deleted person (modelled in convex-test, which serializes mutations; real OCC conflicts are retried by Convex and not separately exercised).

## Limits (residual, not hidden)
This is not comprehensive erasure. It removes the person's records from this workspace's application tables only.
- Hashes are pseudonymous, not anonymous: a hash of a common name can be matched by guessing. Whether keeping them is permitted for a given notice is unresolved (see below).
- Manual entry (Beacon member or intermediary) is screened with the same helpers as discovery, and ambiguity is refused rather than guessed:
  - the same profile link as a removed person: refused (`suppressed`);
  - the same name with no link, when a person of that name was removed: refused (`ambiguous_suppressed`), because it cannot be told apart;
  - the same name with a different link, when the removed person had a link: allowed, as an unrelated person;
  - the same name, even with a link, when the removed person had no link: refused (`ambiguous_suppressed`), because nothing tells them apart.
  Unrelated same-name people are therefore blocked only in the last two cases. There is no resolution tool yet, so an ambiguous refusal stays refused until one is built; the workaround is to enter a profile link that distinguishes the new person from a removed one that had a link.
- No function lifts a suppression.
- Not searched or changed: free text in earlier MVP research summaries, outreach drafts and notes; audit events from before the delete (they hold only ids); exports, screenshots, logs and browser caches; any copy at the provider; Convex platform backups.
- UI entry points, all using the same panel and operation: decision-makers (People tab), and Beacon members and intermediaries (Introductions, Beacon members drawer). An intermediary is a person the team added who has no role at any ACO. There is no bulk delete.
- Past paid searches are not refunded and ledger totals do not change.

## Procedure for a provider notice or a person's request
1. Record the notice (who, when, what) outside the app and outside git. The app stores only a reason code.
2. Within 30 days of a provider notice (the plan's reading of the terms), sign in as an admin, open the account, People & Introductions, and choose Delete… beside the person. For a Beacon member use Introductions, Beacon members, Delete….
3. Choose the reason (provider notice, person's request, other), tick the acknowledgement, confirm. The drawer states what is deleted and kept.
4. Check the result: the person is gone from the table and from every introduction path. Read-only evidence: `bunx convex data professionals` and `bunx convex data suppressions` (hashes only), and the audit row `professional.deleted`.
5. Tell the provider it was done, from your own records. The app does not contact providers.
6. Remove the person from anything you exported or captured outside the app.

Unresolved with the provider (blocking real provider data): retention periods, whether Beacon staff count as "your own customers", terms for LinkedIn-derived data, whether hashed keys satisfy an erasure notice, and Convex cloud backup retention.

## Temporary local provider test (D52)
Status: the one run was made on 2026-12-21, the provider key was removed afterwards and the budget limit was set to 0 (the spending history is kept); steps 2 to 4 below remain to be done. Clean up by **2026-12-28**, or sooner if the provider asks. As an admin, signed in locally:
1. Confirm no discovery run is queued or running, then remove the key (`bunx convex env remove SIXTYFOUR_API_KEY`) and set the budget limit to 0 (`leadership:setBudgetLimit`).
2. On A1033, People & Introductions, choose Delete… for every discovered person, with the matching reason.
3. Check that `bunx convex data professionals`, `affiliations` and `evidenceClaims` hold no rows from the run (`runId`, origin `provider`).
4. Delete any screenshots or exports taken after the run. The pre-run backup is kept outside the repository; it holds no provider-derived data and can be deleted once cleanup is confirmed.

What remains: the run row and audit events (ids, counts, credits), the spend in the ledger, hashed suppression keys (the deleted people cannot be rediscovered), and possibly earlier document versions in the local backend's database files under `.convex/`. Restoring the pre-run backup is not the cleanup method: it also reverts later work and the ledger.
