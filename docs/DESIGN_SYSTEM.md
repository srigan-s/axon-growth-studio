# Design system

A light workspace with a navy sidebar and colored accents. Its type and shapes follow the look of mirrorphysics.com, and it is built on the original Growth Studio components. Tokens are in `app/globals.css`, `app/design.css` and `app/color.css`; the hexagon visuals and motion are in `app/visual.css` (loaded last). Use the tokens instead of raw colors.

## Principles

- Each section is one white card on the pale blue page. Inside it, use dividers and tables, not more boxes. Use `tone="bare"` when the content is already cards.
- Body text is 15px dark navy. Secondary text is slate and meets AA contrast on every tint.
- Blue (`--action`, `--accent`) marks what you can press and what is selected.
- Color carries meaning, as listed below. Don't add a hue for decoration.
- Show what a person needs to decide by default. Put methods, hashes and raw fields behind a disclosure.
- State a caveat once, where it matters.
- Six pages, six workspace tabs. Before adding a page, look for the one it belongs in.
- Long lists show the first five and a "Show all" button. Sources, opportunities and drafts fold, with the first one open.

## Color

Set `data-hue` on an element and use `--hue` for text and bars, `--hue-soft` for its background.

| Hue | Fit score | Agents | Number |
|---|---|---|---|
| Blue | Scientific alignment | 1 to 3, gather sources | Fit |
| Violet | Axon workflow compatibility | 4, checks claims | Match |
| Rose | Evidence of research bottlenecks | | |
| Green | Funding and purchasing capacity | | |
| Teal | Technical integration readiness | 5 and 6, score and match | Estimated value |
| Amber | Commercial timing | 7, drafts for review | |

The steps in the Overview strip use blue, amber, teal, violet and green only to tell them apart. Every hue sits beside a written name or number.

## Visuals

The hexagon is the shared shape. Each one stands for real data, never decoration, except on the landing page.

| Visual | Where | How to read it |
|---|---|---|
| `Journey` | Top of Overview | One step per stage, with its count and a link to that list |
| `HexMap` | Overview | One cell per organization. Darker is a better fit, bigger is more coverage, grey is not a prospect, dashed is not scored, a white dot is researched |
| `HexScore` | Fit tab | One wedge per fit score. An unknown score is a dashed gap with a question mark |
| Customer steps | Top of an organization | One cell per step, from finding them to their other teams. Green with a tick is done, blue is now, white is not yet, a dash means nobody recorded it. The line below says what to do next |
| Hiring map | Organizations, Hiring view | One cell per organization. Dark blue has computational chemistry jobs open, mid blue only related ones, pale none, dashed can't be read |
| Software bars | Organizations, Hiring view | Teams naming each tool in a job post. Blue is a tool Mirror Physics lists for Axon. Choose one to filter the jobs |
| Team cells | Pilot tab, Other teams | One cell per person. Blue is your first team, orange cells in it could introduce you, purple is a team to meet next |
| Ready tiles | Pilot tab, Ready to start | One tile per thing a pilot needs. Green with a tick once someone has said who or what |
| Score cells | Pilot tab, Pilot scorecard | One cell per question. Green with a tick is right, amber with a cross is wrong, white is still to ask. The bar below marks the target and the first try. The customer sees the same cells on their feedback page |
| Voices | Pilot tab, Their feedback | One cell per person who answered. Green with a tick would keep using it |
| Request cells | Overview, What customers ask for | The number of organizations that asked. Green once there are two |
| Steps of the demo agent | Axon match tab | A magnifier is a search and a page is a paper it opened. A green check is a match that counts, and a gray cross is one it turned down, with the reason. The newest step is on top while it works |
| Demo video | Outreach tab | One cell per public source, then one cell per hands-on hour. Dark green hours are given back, light green only at best. In between, Mirror Physics' picture of a demo sits beside the sentence that picked it |
| Agent strip | Research | Seven agents in order, with the status of each |
| Page tiles | Outreach tab, Their page | One tile each for opened, questions and answer. Green with a tick once they opened it, once every question is answered, and once they said yes |
| Plan steps | Pilot tab, Their plan, and the customer's page | One cell per step on Mirror Physics' pricing page. Green with a tick is done, blue is now, white is next. The small cells under the current step count its days, or its weeks in the paid test |
| What they need | Pilot tab, Their plan | One cell per thing to have before the next step. A tick is yes, a cross is not yet, a question mark is not known |
| Where each customer is | Overview | One column per step, with everyone who said yes and what they still need |

Every visual has the same facts in text nearby: the table, the score list or the agent list. Map cells are links, reached with one Tab stop and the arrow keys.

## Motion

- Motion shows where something came from or that it changed. Entrances finish within about 600ms and play once. Only the marker on a running agent repeats.
- Animate only transform, opacity and stroke, so nothing shifts the layout. The sliding highlight in `Segments` is the one exception, and its container clips it.
- All of it sits inside `prefers-reduced-motion: no-preference`. With reduced motion, everything appears in its final state.
- The demo video on Outreach moves for two minutes, so it only ever starts when someone presses Play.

## Showing evidence honestly

- Fit always appears with coverage.
- Unknown is written as unknown. It is never an empty bar or a zero.
- Status is never shown by color alone.
- Facts, inferences and hypotheses carry visible labels.
- Every finding links to its source.

## Components

| File | Use |
|---|---|
| `app/_components/kit.tsx` | `PageHeader`, `Section`, `KpiStrip`, `ScoreRing`, `Meter`, `Count`, `Journey`, `Drawer`, `Toast` |
| `app/_components/HexMap.tsx`, `HexScore.tsx` | The two hexagon visuals; geometry is in `app/_lib/hex.ts` |
| `app/_components/Jobs.tsx` | The Hiring view, the open jobs of one organization and the list on Overview |
| `app/_components/CustomerSteps.tsx` | Where one customer is and what to do next |
| `app/_components/Feedback.tsx`, `Marking.tsx` | What the customer said, and the marking cells shared with their feedback page in `app/feedback/` |
| `app/_components/Teams.tsx` | Their other teams, how Axon fits each one and who could introduce you |
| `app/_components/Ready.tsx`, `Scorecard.tsx`, `ResultPage.tsx` | What a pilot needs before it starts, whether it worked, and the page to show the next team |
| `app/_components/FieldNotes.tsx` | What one organization asked for, and the list of every request on Overview |
| `app/_components/FilmPlayer.tsx`, `film/` | The demo video: choosing and downloading it, then the player (shared with the customer's page), the drawing, the demo's picture, sound and file writing |
| `app/_components/TheirPage.tsx`, `PrivateLink.tsx`, `LinkBox.tsx` | The customer's page from our side, and a private link with its phone code (shared with Feedback) |
| `app/_components/Plan.tsx`, `PlanSteps.tsx` | Their plan and the board on Overview, and the steps the customer sees too |
| `app/_components/CustomerShell.tsx`, `app/for/`, `app/feedback/` | The two pages a customer opens, with no account and no menu. Nothing there may import from the signed-in app |
| `app/_components/ui.tsx` | `Badge`, `Notice`, `EmptyState`, `Spinner` |
| `app/_components/studio.tsx` | `Fit`, `StatusBadge`, `OrgLink`, `External`, `Select`, `Segments`, and the `useTask` and `useUrlState` hooks |

## Layout and access

- Type is Figtree (open license, bundled from `@fontsource-variable/figtree`) and Geist Mono. Headings are weight 500, with tabular figures for numbers.
- Below 860px the sidebar becomes a top bar. Wide tables scroll inside their own container and never widen the page.
- One h1 per page, headings in order, visible focus, and a label on every control. The browser tests run axe on the main pages.
- Filters and tabs live in the URL, so a view can be linked and survives a refresh.

## What is not copied

The style is matched; Mirror Physics' logo, wordmark, illustrations, page copy and private font file are not used. The one exception is the picture of each public demo, on the Axon match tab and in the demo video. It loads from Mirror Physics' site and is shown with where it came from. The only copy is the one inside a video someone downloads. If it can't load, the text stands alone. The hexagon artwork is drawn by `app/_components/HexField.tsx`. Keep the "Not a Mirror Physics product" notices visible on the landing, sign-in and studio pages, because the resemblance makes them more important.
