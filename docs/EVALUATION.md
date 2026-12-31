# Evaluation

Results are in `data/evaluation/results.json` and under Settings, Accuracy. `bun run evaluate` recomputes them. The tests fail if the stored results no longer match the code or fall below set floors.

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

The seven agents have also run with GPT-6.2 Sol, on 2026-12-31:

| Organization | Claims the AI proposed | Kept after the checks | Fit before and after | Cost |
|---|---|---|---|---|
| Eli Lilly | 12 | 11 | 69 → 74 | $0.037 |
| Relay Therapeutics | 12 | 11 | 74 → 75 | $0.049 |

New public records count toward the change in fit too. Read by hand, 10 of the 11 claims about Eli Lilly hold up. The other is a stretch: it counts a solubility calculation as ADMET work. Two companies show that the agents work, not how often they are right.

## The helper on a customer's page

Its answers were all written beforehand, so it can't make up a fact. What can go wrong is understanding the question. A second AI, which hadn't seen the example phrasings, wrote 120 questions to test that:

| Questions | Result |
|---|---|
| 90 that it has an answer for | 58 right at once (64%), 18 passed to a person, 14 given a true answer to a different question |
| The 32 it missed | For 13, the right question was offered one tap away. That makes 79% right or one tap away |
| 30 that only a person can answer | 26 passed to a person, 4 given an answer that didn't fit |

Because of those misreadings, no answer opens with a bare yes or no, and each new answer comes with a "Not what you meant? Ask a person" button. This was a single test, done by hand on 2026-12-30. It isn't in `results.json`, and the questions came from an AI, not from customers.

## The agent that picks a demo

These tests used the small model, Qwen3.5-4B. The right answers come from words in the papers' titles, chosen by the AI that built the agent. The first three rows are papers it hadn't been tuned on. The last may include some that it had.

| Test | Result |
|---|---|
| 86 papers on a GPCR, antibody, peptide or RNA or DNA drug | It gets the kind right for 61 (71%) and misses the rest |
| 12 papers with words that can look like a GPCR but aren't | None is called a GPCR paper |
| 10 papers on a GPCR, which often give only the receptor's name | The agent finds 7, the word rules 4 |
| The second check alone, on 78 right and 133 wrong matches | It keeps 66 of the right ones and lets 2 of the wrong ones through |

It was also run on everything 15 organizations with work on GPCRs published in five years, from 30 to 781 papers and pages each:

- **All 15 get a GPCR demo.** The word rules, reading the same papers, find that work for 12.
- **It starts with the kind of target or drug they name most for 11 of the 14 where that is clear.** For the other 3 it starts with GPCRs, their second most named. The last one works mostly on drug safety and gets the demo on that.
- **It takes 43 to 126 seconds** on a Mac with 16 GB of memory, to open 8 to 24 papers.

This isn't a blind test: one of the 15 was also used for tuning, and the order demos are shown in was changed after seeing these runs. One more change came later: a receptor or kind of drug named in a paper's title no longer counts as only a mention. The first three tests give the same numbers with it. The fourth and the 15 organizations weren't run again. The order changed once more after that: one paper on a kind of drug no longer goes before more than five on small molecules. In none of the 15 did a single paper like that come first, so their results are the same.

This was done by hand on 2026-12-30 and isn't in `results.json`. Claude wasn't tested, because no key was available.

## How far to trust it

- The labels cover 47 records from 12 organizations. **The AI that built the app wrote them, after writing the rules, and it isn't a chemist.** A medicinal or computational chemist should relabel them.
- The organizations were chosen, not sampled.
- The stored text is selected sentences, so recall is relative to those, not to full papers.
- The rule for names like "Eli Lilly and Company" was added after seeing the labels. It moved that pair from "separate" to "ask a person", which still counts as a miss. The labels weren't changed.
- Model mode wasn't evaluated because no key was available.
- Nothing here measures whether an organization would buy.
