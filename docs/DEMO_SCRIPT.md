# Demo script

Install and start the app as the [README](../README.md#run-it-locally) describes. `e2e/demo.spec.ts` tests this path in a browser.

| # | Do this | Point out |
|---|---|---|
| 1 | Open http://localhost:3000 and choose **Open the studio**, then **Load public snapshot** | The independence notice. 190 real organizations load in a few seconds |
| 2 | **Discover**: pick "Computational chemistry biotech" | It says how many match, and **Who was left out** says why the others don't |
| 3 | Choose **Discover next batch** | Each batch mixes new organizations with follow-ups. No AI cost |
| 4 | Star a few organizations | That is the shortlist. Find it again with the Shortlist view in **Organizations** |
| 5 | **Organizations**, **Hiring** view: choose **Check job boards** (about six minutes, so do it beforehand) | Who has computational chemistry jobs open, and which software they name. Boards that can't be read are shown as unknown |
| 6 | Open an organization, such as Relay Therapeutics. It opens on **Fit** | Fit and coverage are separate. Unknown isn't zero |
| 7 | **Evidence** tab: open a source | Each finding has a quote, a link and its checks |
| 8 | Choose **Research**, then **Start research** | Leave "Fetch fresh public sources" on for live data, or turn it off to work offline |
| 9 | Watch the seven agents | Tool calls, warnings and cost for each |
| 10 | Back to **Fit** | Scores are recomputed from verified evidence |
| 11 | **Axon match** tab | What was observed, the hypothesis and what's unknown are kept apart |
| 12 | **Outreach** tab: play the demo video | Two minutes, made from this organization's own public words. Hours and dollars are labelled as examples until you enter the team's numbers |
| 13 | Read the message below it, then choose **Approve**. If you edited it, choose **Submit for review** first | It goes with the video and cites the evidence it relies on. Approval covers that exact text, and an edit reopens review. There is no send button |
| 14 | Look at the people below it | Each name links to the page it came from. An offline run finds none, and the app says so |
| 15 | In the bar at the top, choose **I sent it**, then **They said yes** | The pilot opens only after a yes. From here on, use examples and say so, unless you have a real customer |
| 16 | **Pilot** tab, **Ready to start**: say which data, who gets access, who signed off and who will judge | A pilot can't begin without these four. Each needs a name or a fact, and nothing is filled in for you |
| 17 | **Pilot scorecard**: type in at least five questions, set how many have to be right and choose **Agree and start** | The target locks before anyone sees an answer |
| 18 | **Their feedback**: choose **Make their page**, then **Open it**, and mark each answer as the customer would | They need no account, and their marks appear on the scorecard as they go. If too many are wrong, the engineers fix those and choose **Ask those again** |
| 19 | When enough are right, answer the last questions on their page and choose **Send** | They say whether they would keep using it, and whether you may show it to their other teams |
| 20 | **Other teams**: choose **Find its teams**, then **Write to this team**. A large company such as Bayer shows the most | How Axon fits each team and who could introduce you. A good guess from public papers, not an org chart |
| 21 | **Their feedback**: choose **Add to field notes**, then pick the same request on a second organization's **History** tab | The second one says **Build it once**, and **Overview** lists what customers ask for |
| 22 | **Pilot** tab: edit a section of the proposal, then download Markdown or print | 18 sections. Missing baselines are stated, not invented |
| 23 | **Settings**: Accuracy and Activity log | Measured results, cost and the audit trail |

Live runs took 6 to 40 seconds when measured. For a presentation, do one live run beforehand in case a public service is slow.

If someone asks "is this a real customer?": the organization and its evidence are real. The need for Axon is a hypothesis, and the app says so.
