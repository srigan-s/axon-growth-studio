# Demo script

Install and start the app as the [README](../README.md#run-it-locally) describes.

## One company, two minutes

This also works for a company your audience names. Nothing has to be prepared beforehand.

1. Open http://localhost:3000 and choose **Organizations**.
2. Pick a company. If it isn't listed, choose **Add organization** and type its name and website.
3. Choose **Run research**, then open the **Outreach** tab.
4. Its own two-minute video appears there by itself. Press **Play**, or choose **Download video** for an MP4.
5. Below the video, choose **Make their page** and scan the code with a phone on the same Wi-Fi. Ask it something, then choose **Yes, let's try it**. The bar at the top of your screen moves by itself.

If the phone can't connect, that Wi-Fi keeps devices apart. Join both to a phone's hotspot and reload, because the code changes with the network.

In 17 first-time live runs the video appeared 4 to 11 seconds after choosing **Run research**. Three of those companies were typed in, not picked from the list.

Every video uses the company's own name, quotes and workflow. The Axon demo inside it is matched to their own public work, meaning their papers or other public sources such as their website, when that mentions GPCRs, antibodies, peptides or small molecules. That happened in 23 of 27 live runs. Otherwise it shows a general example and says so. For a GPCR one, pick Structure Therapeutics.

Of the 190 public organizations, 165 get a video. The other 25 don't, on purpose, and their page says why: 18 may compete with Axon, 6 are out of scope and 1 has no public work that Axon covers.

Without internet, open **Research**, turn off "Fetch fresh public sources" and start it there. The video is then made from the public records already stored. It leaves out the picture from Mirror Physics' site, and fewer demos are matched to the company's own work. Two companies, Aqemia and Nuvalent, need the live run to get a video.

## The full tour

`e2e/demo.spec.ts` tests this path in a browser.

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
| 9 | Watch the seven agents | Tool calls, warnings and cost for each. With an OpenAI key, a blue label names the model, and opening a row shows what the AI was asked for |
| 10 | Back to **Fit** | Scores are recomputed from verified evidence |
| 11 | **Axon match** tab: choose **Check their papers** and watch it look, then **Open the demo**. With the small model this takes about two minutes, so check the organization you'll show beforehand and open **How it looked** instead | An AI agent searches their papers, opens the closest ones and checks each match twice. It ends with Mirror Physics' own public demos that fit, each with the sentence that shows it. Below them, what was observed, the hypothesis and what's unknown are kept apart |
| 12 | **Outreach** tab: play the demo video | Two minutes, made from this organization's own public words, with the Axon demo that fits its papers about 45 seconds in. Hours and dollars are labelled as examples until you enter the team's numbers |
| 13 | Read the message below it, then choose **Approve**. If you edited it, choose **Submit for review** first | It goes with the video, cites the evidence it relies on and links to the demo that fits. Approval covers that exact text, and an edit reopens review. There is no send button |
| 14 | Look at the people below it | Each name links to the page it came from. An offline run finds none, and the app says so |
| 15 | **Their page**, below the video: choose **Make their page**, then scan the code with a phone on the same Wi-Fi. **See it first** shows it here without counting as a visit | Their video, the demo that fits, the plan and three buttons, with no account. The bar at the top moves on as soon as they open it. From here on, use examples and say so, unless you have a real customer |
| 16 | On the phone, choose **Ask a question** and ask "Is it free to try?", then "What does it cost?" | The first is answered from Mirror Physics' pricing page, with a link. No prices are published, so the second also waits for you below the link. Your reply appears on the phone |
| 17 | On the phone, choose **Yes, let's try it** | The pilot opens by itself. Without a phone, choose **I sent it** and **They said yes** in the bar |
| 18 | **Pilot** tab, **Their plan**: choose **Start Explore** | The three steps are Mirror Physics' own. What they need to move up is our list, and it ticks itself off as the pilot goes. A price appears only once you type one in. **Overview** shows every customer on their step |
| 19 | **Ready to start**: say which data, who gets access, who signed off and who will judge | A pilot can't begin without these four. Each needs a name or a fact, and nothing is filled in for you |
| 20 | **Pilot scorecard**: type in at least five questions, set how many have to be right and choose **Agree and start** | The target locks before anyone sees an answer |
| 21 | **Their feedback**: choose **Make their feedback page**, then **Open it**, and mark each answer as the customer would | They need no account, and their marks appear on the scorecard as they go. If too many are wrong, the engineers fix those and choose **Ask those again** |
| 22 | When enough are right, answer the last questions on their page and choose **Send** | They say whether they would keep using it, and whether you may show it to their other teams |
| 23 | **Other teams**: choose **Find its teams**, then **Write to this team**. A large company such as Bayer shows the most | How Axon fits each team and who could introduce you. A good guess from public papers, not an org chart |
| 24 | **Their feedback**: choose **Add to field notes**, then pick the same request on a second organization's **History** tab | The second one says **Build it once**, and **Overview** lists what customers ask for |
| 25 | **Pilot** tab: edit a section of the proposal, then download Markdown or print | 18 sections. Missing baselines are stated, not invented |
| 26 | **Settings**: Accuracy and Activity log | Measured results, cost and the audit trail |

Live runs took 5 to 12 seconds when last measured, and up to 40 when a public service was slow. For a presentation, do one live run beforehand.

If someone asks "is this a real customer?": the organization and its evidence are real. The need for Axon is a hypothesis, and the app says so.
