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

## What the AI does

Every agent works by fixed rules: word lists, patterns and arithmetic, free and repeatable. With `OPENAI_API_KEY` set, each one also asks GPT-6.2 Sol one question. Code checks the answer before anything is saved.

| # | Agent | Asks the AI for | What code checks |
|---|---|---|---|
| 1 | Organization | A short description of the organization, and claims its website supports | At most 400 characters, only numbers it was given, no links and no promises |
| 2 | Scientific | Claims the word search missed, from up to 12 papers | The quote is in the source, word for word. The claim is labelled as inference and never gets high confidence |
| 3 | Commercial | The same, from up to 12 grants and trials | The same |
| 4 | Verification | A second look at each of those claims: do the words themselves say it, or only mention it? | A no removes the claim. A yes can't save one the rules refuse |
| 5 | Fit | The score in plain words | The score is arithmetic. The text may use only the numbers behind it |
| 6 | Architect | Up to three questions for a first talk about the best match | One sentence each, a real question, only known numbers |
| 7 | Outreach | The message, rewritten around their own work | The greeting, the line about Axon, the demo, the links and the sign-off are unchanged. It passes the same draft check as every message, and a person still approves it |

- **What the rules wrote stays** when an answer fails its check or a call fails. The run says so.
- **A description isn't evidence.** It can't change the score. It uses the registry record, the topics OpenAlex lists most often for their work, and website pages if any were read.
- **Fetched text is data.** Each prompt says so, and a source that seems to give instructions to an AI is left out.
- **Only public text is sent.** Contacts, notes and customers' answers never are.
- **Nothing is asked twice.** The architect keeps its questions while the evidence behind them is the same. A claim the AI found stays for later runs, and every run checks it against the source again.

The prompts and checks are in `domain/ai.ts`, and the one paid call is in `convex/lib/openai.ts`. The agent rows on a run show the model's name when that agent used it.

## Failures

| What happens | Result |
|---|---|
| A registry is busy or times out | Up to 3 attempts, waiting as long as it asks if that is 30 seconds or less, then a warning. The run continues with stored records |
| A website blocks, redirects to another domain or is slow | At most 2 attempts of 8 seconds each, then a warning |
| A step crashes | The workflow retries it, up to 4 attempts |
| The server restarts | The workflow resumes. Finished agents are skipped |
| You cancel | Nothing further starts, and what was found is kept |
| You retry a failed or cancelled run | It continues from the first unfinished agent |
| The AI fails, or its answer fails a check | That agent keeps what the rules wrote, and the run says so. A paid call is never repeated automatically |
| The spend or run limit is reached | Rules only, with a warning |
| There's no key | Rules only |

## Cost limits

Before a model call, the ledger reserves its worst-case cost and refuses if that would pass the workspace limit. Afterwards it records the actual cost. If the reply was lost, it charges the full reservation, so spending isn't under-reported.

## Untrusted text

Web pages and papers may contain instructions aimed at an AI.

- Sources with such text are left out of model prompts, and their claims are rejected.
- In a research run the model has no tools. It can only fill in a fixed form: claims from a fixed list of labels, each with a quote, or a short text that code then checks. The agent that picks a demo has two tools, and they only search and open one organization's stored papers.
- A claim with an unknown label or source is dropped, and a quote that isn't in its source is rejected. Neither is repaired.
- No page or model output can set a score, approve a draft or change a stage.

Pattern checks can miss a new attack. The other limits are there to contain one that gets through.

## The agent that picks a demo

This one is separate from the seven. It finds the public Axon demos closest to a team's own work, on request or as part of live research. The code is in `domain/demoAgent.ts`.

```mermaid
flowchart LR
  P[Five years of papers<br/>and stored sources] --> F[Code: nine first searches,<br/>the same for every team]
  F --> R
  S[Model: searches in its own words<br/>and chooses what to open] --> R[Model: reads one paper and<br/>answers 11 yes or no questions]
  R --> W[Code: are those words<br/>in the paper?]
  W --> C[Model, with fresh eyes:<br/>is the paper really about that?]
  C --> S
  C --> K[Code: ranks and looks up<br/>up to four demos]
```

- **Three jobs, and none sees more than it needs.** The search chooses the words and the papers. The reader sees one paper and copies the words behind each yes. The checker sees one paper and one yes, and answers twice: is this what the paper is about, and is it the authors' own work or only a mention? An unclear answer is a no. The second question is skipped when the title names the receptor or the kind of drug, because then it isn't a mention.
- **The model only answers plain questions.** It isn't asked to pick a demo. In tests a small model was good at one yes or no question about one paper, and poor at choosing from a list.
- **Code decides what counts.** Words that aren't in the paper are dropped, and so is a yes on peptides whose words only name an antibody. Kinds of target and drug come before kinds of work, then more papers win, and GPCRs win a tie. There are two exceptions for a team that works mostly on small molecules: one kind of work goes first when it is in over half of the papers opened, and one paper on a kind of drug doesn't go before more than five on small molecules, unless it is on a GPCR. Nothing the model writes reaches a customer.
- **No kind of drug is forgotten.** The first searches cover GPCRs, antibodies, peptides and RNA or DNA drugs for every team. A team with 24 papers or fewer has all of them read.
- **It has limits.** 24 papers, 10 rounds of searching and 7 minutes. Two organizations are read at a time, and the others wait in line.
- **You can follow it.** The app shows each search with its number of hits, each paper it opened and each match it turned down, with the reason.

| Model | When | Cost |
|---|---|---|
| Qwen3.5-4B, run by llama.cpp on this computer | After `npm run model` | Free. Papers don't leave the computer, and only an address on this computer is accepted |
| Claude Sonnet 5.5 | With `ANTHROPIC_API_KEY` | Each call reserves budget first. When the budget is used up, the search stops and says so |
| None | Otherwise | Fixed rules pick by the words in the papers, as [Data sources](DATA_SOURCES.md#demos-to-show) describes |

If a search fails, the last good answer stays and the app says what went wrong. [How well it works](EVALUATION.md#the-agent-that-picks-a-demo).

The `readers` work pool only limits how many organizations are read at once. The research workflow is still the one that runs a research run from start to finish.

## The helper on a customer's page

This one is separate too. It answers people at one company, on their private page, and it says that it is automated.

- **It picks answers and never writes them.** `domain/answers.ts` holds 60, about what Mirror Physics' public pages say and what the company's own page shows. Those from a public page link to it. None opens with a bare yes or no, because the question may have been misread. There is no model and no key.
- **It compares words.** `domain/ways.ts` lists over 2,500 ways to ask, about 300 of them things it shouldn't try to answer. `domain/asking.ts` learns from that list and allows for typing mistakes. Tools and rules asked about by name, such as HIPAA, are looked up in a list instead.
- **When it isn't sure, or the public pages don't say, a person answers.** The customer is told so, and the question waits on the Outreach tab and on Overview. The reply shows on their page. They can also tap a similar question, or ask for a person when an answer missed the point.
- **It knows only what is on that page.** It can't see scores, notes, contacts, prices or other customers.
- **What people type can't steer it.** The text is matched and stored, and nothing in it is followed as an instruction.

To teach it something, add a way to ask in `ways.ts` or an answer in `answers.ts`. [How well it works](EVALUATION.md#the-helper-on-a-customers-page).

## What people decide

Agents move an organization no further than "research completed". Qualifying, proposing, approving and contacting are human actions. The outreach agent may rewrite or withdraw only its own undecided drafts.

On a customer's page, only the customer moves things: opening it counts as contacted, and their answer sets the stage. The helper can't.
