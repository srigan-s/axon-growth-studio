# Demo script

Install and start the app as the [README](../README.md#run-it-locally) describes. `e2e/demo.spec.ts` tests this path in a browser.

| # | Do this | Point out |
|---|---|---|
| 1 | Open http://localhost:3000 and choose **Open the studio**, then **Load public snapshot** | The independence notice. 190 real organizations load in a few seconds |
| 2 | **Discover**: pick "Computational chemistry biotech" | It says how many match, and **Who was left out** says why the others don't |
| 3 | Choose **Discover next batch** | Each batch mixes new organizations with follow-ups. No AI cost |
| 4 | Star a few organizations | That is the shortlist. Find it again with the Shortlist view in **Organizations** |
| 5 | Open an organization, such as Relay Therapeutics. It opens on **Fit** | Fit and coverage are separate. Unknown isn't zero |
| 6 | **Evidence** tab: open a source | Each finding has a quote, a link and its checks |
| 7 | Choose **Research**, then **Start research** | Leave "Fetch fresh public sources" on for live data, or turn it off to work offline |
| 8 | Watch the seven agents | Tool calls, warnings and cost for each |
| 9 | Back to **Fit** | Scores are recomputed from verified evidence |
| 10 | **Axon match** tab | What was observed, the hypothesis and what's unknown are kept apart |
| 11 | **Pilot** tab: edit a section | 18 sections. Missing baselines are stated, not invented |
| 12 | **Outreach** tab: look at the contacts | Each name links to the page it came from. An offline run finds none, and the app says so |
| 13 | Read the draft below them | It cites the evidence it relies on |
| 14 | Choose **Approve**. If you edited the draft, choose **Submit for review** first | Approval covers that exact text, and an edit reopens review. There is no send button |
| 15 | **Pilot** tab: download Markdown or print | |
| 16 | **Settings**: Accuracy and Activity log | Measured results, cost and the audit trail |

Live runs took 6 to 40 seconds when measured. For a presentation, do one live run beforehand in case a public service is slow.

If someone asks "is this a real customer?": the organization and its evidence are real. The need for Axon is a hypothesis, and the app says so.
