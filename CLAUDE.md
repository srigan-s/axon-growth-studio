# Axon Growth Studio developer instructions

Read README.md and docs/ARCHITECTURE.md first. This is an independent demonstration: never imply it is an official Mirror Physics product.

## Truthfulness

- Never invent organizations, papers, grants, contacts, results or product capabilities.
- `domain/capabilities.ts` holds what Mirror Physics publishes, with a URL. Label anything else as inferred or not documented.
- Show unknown as unknown, never as zero. Keep fact, inference and hypothesis apart. A published limitation is not evidence of an internal problem.
- Scores, capability matches and approvals are deterministic code. A model may only propose: claims, a description, questions, wording and which demo to show. The verifier decides whether a claim counts, and code checks every other answer before it is saved (quotes are in the source, no new number or link, the fixed sentences are still there). If a check fails, what the rules wrote stays.

## Engineering

- Strict TypeScript, Next.js, Convex, Clerk. `domain/` is pure: no database and no clock. Only `domain/sources/` touches the network.
- Convex Workflow owns orchestration, retries and resume. Don't build a second one.
- Authorize on the server: `requireMember`, `assertOwned`, then `audit` for changes. Never trust roles or ownership from the client.
- Treat fetched pages and model output as untrusted data. Fetch only through `domain/sources/http.ts`.
- Reserve budget before a paid call and settle it afterwards. Never retry a paid call automatically.
- Nothing may send a message. Export is the last step.
- Pin versions. Don't add a dependency without a reason.
- If a rule, a weight or the snapshot changes, update its version and run `bun run evaluate`. Don't edit `data/evaluation/labels.json` to fit the results.

## UI

- Keep the design system in docs/DESIGN_SYSTEM.md. Reuse `app/_components/{kit,studio,ui}.tsx`.
- Every page needs loading, empty and error states, works at 390px and passes axe.
- Don't key a form by a value its own save changes: the saved message would disappear.

## Safety

- No secrets or personal contact data in code, fixtures or logs. The repository is public: run `bun run secrets` before pushing.
- No automatic push to main, merge, deployment or account creation.
- Keep the docs in step with the code.
