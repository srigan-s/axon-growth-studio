# Evaluation

Results are in `data/evaluation/results.json` and in the Evaluation view of Agent activity. `bun run evaluate` recomputes them. The tests fail if the stored results no longer match the code or fall below set floors.

| Question | Result |
|---|---|
| Is each counted quote really in its stored source? | 4,220 of 4,220. Another 8 claims were rejected |
| Do sources belong to the organization? (47 papers checked against the printed affiliation) | 44 of 47 confirmed |
| Are the right workflows found? | Precision 71.8%, recall 93.8% (61 right, 24 extra, 4 missed) |
| Are the right capabilities suggested? | Precision 73.5%, recall 90.0% |
| Are possible duplicates handled as labelled? (20 pairs) | 13 of 20, with no wrong merges |
| Does the same evidence give the same score? | 190 of 190 |
| Does the ranking survive changing each weight by 20%? | Yes. At least 9 of the top 10 stay in all 12 trials |
| How much is known, on average? | 69% coverage |

## What this means

- **More than one in four detected workflows is a false alarm.** Often the paper mentions a method that isn't its own work. That is why every opportunity shows its quotes and starts as something to validate.
- **Entity matching errs towards not merging.** Of the 7 misses, 5 were kept separate without asking, mostly trading names such as "Recursion" and "Recursion Pharmaceuticals". The other 2 were sent to a person instead of being merged.
- **Timing is mostly unknown.** The snapshot covers it for only 7 of 190 organizations. Live research can add to it from careers and news pages.
- The 3 unconfirmed papers are from Recursion, XtalPi and Relay. OpenAlex links them, but the check couldn't confirm the printed affiliation.

| Dimension | Organizations with evidence |
|---|---|
| Scientific alignment | 190 |
| Workflow compatibility | 190 |
| Integration readiness | 105 |
| Research bottlenecks | 96 |
| Funding capacity | 70 |
| Commercial timing | 7 |

## Live research

16 organizations were researched against live services on 2026-12-25: 169 requests, 1,166 claims kept and $0.00 of model spend (rules mode). Six websites couldn't be read: Recursion, Genesis and Terray (redirect to another domain), Vertex (blocked), Psivant (not found) and Leiden (timed out). `live-runs.json` has the totals, without contact names.

## How far to trust it

- The labels cover 47 records from 12 organizations. **The AI that built the app wrote them, after writing the rules, and it isn't a chemist.** A medicinal or computational chemist should relabel them.
- The organizations were chosen, not sampled.
- The stored text is selected sentences, so recall is relative to those, not to full papers.
- The rule for names like "Eli Lilly and Company" was added after seeing the labels. It moved that pair from "separate" to "ask a person", which still counts as a miss. The labels weren't changed.
- Model mode wasn't evaluated because no key was available.
- Nothing here measures whether an organization would buy.
