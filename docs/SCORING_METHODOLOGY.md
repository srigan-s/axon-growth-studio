# Scoring methodology

Version `fit-1.0.0`, in `domain/scoring.ts`. No model sets a score. The same evidence always gives the same result.

**Fit** answers "how well does the evidence we have match?" **Coverage** answers "how much of the picture do we have?" They are always shown together.

## What counts as evidence

A claim counts only if all of these hold (`domain/verification.ts`):

- its source is stored and has an HTTPS address
- the quote appears word for word in that source
- the source is linked to the organization
- the source is under 6 years old, or undated
- the source has no text aimed at an AI system
- the claim isn't a hypothesis

These checks show that a claim is quoted and attributed correctly. They don't show that the source is right.

## The six dimensions

Each is 0 to 100, or unknown. `sat(x, k) = 1 − e^(−x/k)`, so the first few sources matter most.

| Dimension | Weight | Formula | Unknown when |
|---|---|---|---|
| Scientific alignment | 25 | 45·sat(workflow sources, 6) + 25·sat(small-molecule sources, 4) + 30·sat(OpenAlex topic works, 15) | No workflow or modality evidence |
| Axon workflow compatibility | 25 | Average strength of the four best-evidenced workflows, where strength is sat(claims, 2) and a claim below high confidence counts 0.6. Minus 12 for each sign that the organization sells discovery software, up to 36 | No workflow evidence |
| Evidence of research bottlenecks | 15 | 25 + 15 per source, capped at 70 | No limitation described |
| Funding and purchasing capacity | 15 | Active NIH awards (20 to 50 by amount) + active trials (25 to 45 by number) + 35 if financing is mentioned, capped at 85 | None of these |
| Technical integration readiness | 10 | 20 + 18 per named tool that Axon also lists + 8 per other tool, capped at 90 | No tool named |
| Commercial timing | 10 | 40 for hiring + 30 for a grant begun in the past 18 months + 35 for financing dated in the past 18 months, capped at 85 | None of these |

The caps are deliberate. A limitation described in a paper is about the field, not this organization. Grants and trials show resources, not a software budget. Hiring doesn't show intent to buy.

## Combining them

```
fit      = weighted average of the known dimensions
coverage = weight of the known dimensions ÷ total weight
ranking  = fit × (0.4 + 0.6 × coverage) × status multiplier
```

| Status | Multiplier |
|---|---|
| Prospect | 1 |
| Existing association with Mirror Physics | 0.5 |
| Possible competitor | 0.4 |
| Out of scope | 0.1 |

**Example.** Fit 80 at 50% coverage ranks at 80 × 0.7 = 56. Fit 65 at 100% coverage ranks at 65. The better-evidenced organization comes first, while the other still shows a high fit worth researching.

Each strategy can set its own weights. That changes fit, coverage and rank, never the dimension scores.

## Matching Axon capabilities

Version `match-1.0.0`, in `domain/matching.ts`. A capability can match only if a verified claim describes one of its workflows. Similar wording alone never creates an opportunity.

```
match = 0.60 × workflow evidence
      + 0.15 × shared tools
      + 0.10 × wording similarity
      + 0.15 × how clearly Mirror Physics documents it
```

The weights and caps are judgments. They aren't fitted to sales outcomes, because there are none. [EVALUATION.md](EVALUATION.md) tests how far the ranking depends on them.

## Estimated value

In `domain/value.ts`. Shown beside each match, in hours and dollars a month:

```
hours freed = runs a month × hands-on hours a run × share of that time removed
dollars     = hours freed × cost of an hour
```

Public sources don't say how often a team runs a workflow, how long it takes or how much Axon saves. The starting numbers are placeholders chosen for this demo and labelled "Example numbers, not evidence" until someone enters the team's own. All capabilities start with a 20 to 40% share and $100 an hour. The estimate never changes match, fit or ranking, and isn't put in a proposal or draft. The demo video shows it with the same label. Estimates for different matches can cover the same hours, so don't add them up.

## Warmth

In `domain/warmth.ts`. It answers a different question from fit: is there a reason to talk now?

| Signal | Points |
|---|---|
| Hiring computational chemists | 30 |
| New funding, last 12 months | 25 |
| New R&D leader, last 12 months | 20 |
| Investing in computational tools, last 12 months | 15 |
| Relevant person found, with a profile link | 10 |

The first four count only with a source and at least 65% confidence, and the dated ones need a date. 50 or more is warm. If none of the first four could be checked, warmth is unknown, not zero. The points are judgments, not fitted to sales outcomes. Warmth never changes fit, coverage or ranking, and doesn't mean the organization knows Mirror Physics or wants to buy.

The definitions shown in the app come from `domain/explain.ts`. A test checks its maximum for each of the six scores against the scoring code.
