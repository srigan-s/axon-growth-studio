# Backend contracts (logical Convex function names)

> **Historical design, mostly superseded.** The logical function names below were the plan. The functions that exist are inventoried in "As built" at the end of this file; behavior is defined by the code and the tests. Not built: `evidence.*`, `runs.*`, `qualifications.assess`, `contacts.*`, `drafts.*` (replaced by `outreach.*`), `exports.create`, `suppression.set` (suppression is a side effect of `leadership.suppressProfessional` and `lifecycle.deleteProfessional`), `policy.activate` (replaced by `qualificationStrategy.*`) and `outcomes.record`.

Roles (D17): admin = membership, configuration, imports; analyst = research, evidence inspection, draft preparation; reviewer = evidence review, outreach approval, approved exports. A member may hold several roles. Roles and workspace come from server-side membership, never from client input. Not HTTP routes by default. Public functions derive actor/workspace membership from auth; workspaceId selector checked server-side. Internal functions inaccessible to browser/model. Every mutation validates runtime types and domain constraints. Structured errors: UNAUTHENTICATED, FORBIDDEN, NOT_FOUND (cross-workspace), INVALID_INPUT, CONFLICT, POLICY_BLOCKED, STALE_EVIDENCE, BUDGET_EXHAUSTED, PROVIDER_UNAVAILABLE, PARTIAL_RESULT. No secret/raw provider error in UI.

| Function | Kind / role | Input -> output / constraints |
|---|---|---|
| organizations.list | query / member | filters, cursor, limit<=50 -> page + nextCursor; stable sorting |
| organizations.get | query / member | orgId -> profile, latest assessment and references |
| evidence.list | query / member | orgId, cursor -> evidence with source dates/status |
| ingestion.start | mutation / admin | datasetKey, expected SHA-256 of the CSV bytes, operationKey -> runId; server-resolved source only; reuse of an identical hash returns the existing snapshot |
| research.start | mutation / analyst | orgId, requestedDimensions, operationKey -> runId; reserve budget |
| runs.get | query / member | runId -> sanitized stage summaries |
| runs.cancel | mutation / analyst | runId -> cancel_requested; idempotent |
| evidence.review | mutation / reviewer | evidenceId, expectedRevision, supported/rejected/disputed, rationale -> revision + audit |
| qualifications.assess | mutation / analyst | orgId, expectedEvidenceRevision, policyVersion -> immutable assessment; server computes |
| opportunities.list | query / member | assessmentId -> catalog matches and supporting IDs |
| contacts.upsert | mutation / analyst | orgId, name, role, evidenceIds, professionalAddress? -> contact; candidate status |
| contacts.verify | mutation / reviewer | contactId, source refs, expectedRevision -> verified identity/role; address separately verified |
| drafts.generate | mutation / analyst | orgId, assessmentId, contactId?, kind, operationKey -> runId; policy preflight |
| drafts.edit | mutation / analyst | draftId, expectedRevision, subject/body/brief, clauseMap -> new revision; revalidate |
| drafts.submit | mutation / analyst | draftId, revisionId -> pending_review or policy error |
| drafts.review | mutation / reviewer | draftId, revisionId, expectedHash, approve/reject, rationale -> approval/rejection record |
| exports.create | mutation / reviewer | draftId, approvalId, operationKey -> immutable exportId, format payload; transaction policy recheck |
| suppression.set | mutation / admin | scope, key, reason, active -> audit; recheck affected exports on future request |
| policy.activate | mutation / admin | validated immutable version -> activation audit |
| outcomes.record | mutation / analyst | orgId, eventType, date, source, synthetic -> outcome ID |

Internal interfaces (D22; workflow steps pass record IDs, not payloads): `importChunk(snapshotId, chunkId)` (rows read from staged storage), `activateSnapshot(snapshotId, manifestHash)` (compare-and-set), `reserveBudget(operationId, limits)`, `recordStepResult(operationId, stepKey, resultRef, expectedStateVersion)`, `recordUsage(operationId, attemptId, usage)`, `finalizeOperation(operationId, expectedStateVersion, status)`. Execution journal, scheduling and transient retries are Convex Workflow/Workpool; these functions hold business state only. Validate workspace/org ownership even internal; only the orchestrator calls. Transactional audit on state changes. All caller-generated operation keys scoped to workspace + operation + canonical input hash; reuse different payload => conflict. Retryable provider codes (timeout, 429, 5xx) only; malformed schema, policy, auth and permanent 4xx do not retry automatically.

## Example DTO shapes (specification, not code)
Qualification: orgId, policyVersion, asOf, dimensions[{id,weight,tier|null,evidenceIds,reason}], observedFit|null, coverage, lowerBound, upperBound, disposition, readinessIssues[].
Draft: revisionId, kind, recipientId|null, subject|null, body, claims[{text,evidenceIds,catalogRefs,kind}], inputHash, policyVersion, catalogVersion, status. Claim map required for factual clauses; unsupported clauses block submission. Server validates evidence refs and human reviews semantic support; no claim of automatic perfect entailment.
Discovery brief: facts[], hypotheses[], financialProxies[], confirmedBudget|null, openQuestions[], stakeholders[], recommendedWorkflows[], evidenceRefs[], reviewer metadata. All outputs include independent prototype label in demo mode. Export Markdown/JSON only; PDF deferred.


## As built (public Convex functions)
Every function requires an authenticated member of the workspace except the two bootstrap functions and the caller's own membership lookups. Mutation roles are enforced in each function with `requireMember(ctx, workspaceId, roles)`; see the module for the exact roles. Internal functions are not callable by browsers.

| Module | Public functions |
|---|---|
| `organizations` | `list`, `get` |
| `snapshots`, `ingestion` | `list`, `get`, `overview`, `enrichmentOverview`; `startRosterImport`, `startPinnedRosterImport`, `startPinnedImport` |
| `qualificationStrategy` | `active`, `save`, `reset` |
| `research` | `startResearch`, `budgetStatus`, `listForOrganization` |
| `outreach` | `getForOrganization`, `requestDraft`, `saveEdit`, `approve`, `revoke` |
| `discovery` | `run`, `inbox`, `batchDetail`, `review`, `history` |
| `workspaceViews` | `activity`, `outreachHub`, `overview`, `shortlistList`, `isShortlisted`, `toggleShortlist` |
| `leadership` | `startDiscovery`, `listRuns`, `budgetStatus`, `listPeople`, `confirmClaim`, `setReviewState`, `resolveIdentityConflict`, `suppressProfessional` |
| `network` | `addBeaconMember`, `addIntermediary`, `listNetworkPeople`, `listConnections`, `addEdge`, `confirmEdge`, `endEdge`, `replaceEdge`, `loadSynthetic`, `listPathsForOrganization`, `peopleOverview` |
| `lifecycle` | `deleteProfessional` |
| `notes` | `list`, `add`, `update`, `remove` |
| `memberships`, `bootstrap` | `whoami`, `mine`, `setRoles`; `claimStatus`, `claimFirstAdmin` |
