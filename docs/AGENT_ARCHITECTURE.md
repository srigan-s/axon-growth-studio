# Agent architecture

A research run has seven steps, run in order by a durable Convex workflow (`convex/researchWorkflow.ts`). An "agent" here is a bounded step with one job, its own status and a recorded result, not a free-roaming chatbot.

| # | Agent | Job | Uses the network |
|---|---|---|---|
| 1 | Organization | Check the registry record and read the organization's website | Yes |
| 2 | Scientific | Find publications and the workflows, tools and modalities they describe | Yes |
| 3 | Commercial | Find grants and trials | Yes |
| 4 | Verification | Check every claim and mark it eligible or rejected, with a reason | No |
| 5 | Fit | Rescore from eligible claims | No |
| 6 | Architect | Match capabilities; write opportunities and the pilot proposal | No |
| 7 | Outreach | Write a draft for review, if fit is at least 25 and there is evidence to cite | No |

Each records its status, times, tool calls, warnings, result and cost. The app shows these facts. It doesn't show or store model reasoning.

## Rules and model modes

**Rules** is the default: word lists and patterns, free and repeatable. **Model** adds one Claude call in the scientific agent, which proposes further claims from up to 12 sources. They pass through the same verifier, are labelled as inference and never get high confidence.

## Failures

| What happens | Result |
|---|---|
| A registry is busy or times out | Up to 3 attempts, waiting as long as it asks if that is 30 seconds or less, then a warning. The run continues with stored records |
| A website blocks, redirects to another domain or is slow | At most 2 attempts of 8 seconds each, then a warning |
| A step crashes | The workflow retries it, up to 4 attempts |
| The server restarts | The workflow resumes. Finished agents are skipped |
| You cancel | Nothing further starts, and what was found is kept |
| You retry a failed or cancelled run | It continues from the first unfinished agent |
| The model fails, or there's no key or budget | Rules only, with a warning. A paid call is never repeated automatically |

## Cost limits

Before a model call, the ledger reserves its worst-case cost and refuses if that would pass the workspace limit. Afterwards it records the actual cost. If the reply was lost, it charges the full reservation, so spending isn't under-reported.

## Untrusted text

Web pages and papers may contain instructions aimed at an AI.

- Sources with such text are left out of model prompts, and their claims are rejected.
- The model has no tools. It can only return claims from a fixed list of labels, each with a quote.
- A claim with an unknown label or source is dropped, and a quote that isn't in its source is rejected. Neither is repaired.
- No page or model output can set a score, approve a draft or change a stage.

Pattern checks can miss a new attack. The other limits are there to contain one that gets through.

## What people decide

Agents move an organization no further than "research completed". Qualifying, proposing, approving and contacting are human actions. The outreach agent may rewrite or withdraw only its own undecided drafts.
