# Demo script

Install and start the app as the [README](../README.md#run-it-locally) describes. `e2e/demo.spec.ts` tests this path in a browser.

| # | Do this | Point out |
|---|---|---|
| 1 | Open http://localhost:3000 and choose **Open the studio**, then **Load public snapshot** | The independence notice. 190 real organizations load in a few seconds |
| 2 | **Strategies**: open "Computational chemistry biotech" | It says how many match and why the others don't |
| 3 | **Discovery**: pick that strategy and choose **Discover next batch** | Each pick says whether it is new or a follow-up. No AI cost |
| 4 | Open an organization, such as Relay Therapeutics, then **Qualification** | Fit and coverage are separate. Unknown isn't zero |
| 5 | **Evidence** tab | Each finding has a quote, a link and its checks |
| 6 | Add it to the shortlist | |
| 7 | **Research**: choose it and **Start research** | Leave "Fetch fresh public sources" on for live data, or turn it off to work offline |
| 8 | Watch the seven agents | Tool calls, warnings and cost for each |
| 9 | Back to **Qualification** | Scores are recomputed from verified evidence |
| 10 | **Opportunities** tab | What was observed, the hypothesis and what's unknown are kept apart |
| 11 | **Proposal** tab: edit a section | 18 sections. Missing baselines are stated, not invented |
| 12 | **Contacts** tab | Each name links to the page it came from. An offline run finds none, and the app says so |
| 13 | **Outreach** tab: read the draft | It cites the evidence it relies on |
| 14 | Choose **Approve**. If you edited the draft, choose **Submit for review** first | Approval covers that exact text, and an edit reopens review. There is no send button |
| 15 | **Proposal** tab: download Markdown or print | |
| 16 | **Agent activity** | Runs, cost, evaluation results and the audit trail |

Live runs took 6 to 40 seconds when measured. For a presentation, do one live run beforehand in case a public service is slow.

If someone asks "is this a real customer?": the organization and its evidence are real. The need for Axon is a hypothesis, and the app says so.
