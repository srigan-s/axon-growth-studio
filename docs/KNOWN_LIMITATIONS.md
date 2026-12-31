# Known limitations

## Not tested

- **Claude.** No Anthropic key was available for the agent that picks a demo. Parsing, budget and failure handling are tested without a real call. The agent did run for real, on the small model.
- **How often the research AI is right.** It has run for real on two companies, and its claims were read by hand ([the runs](EVALUATION.md#live-research)). The accuracy figures are for the rules only.
- **Sixtyfour.** No key was available. The client follows the public documentation and is tested against stubbed replies, never the real service.
- **Clerk sign-in and hosting.** No Clerk or Convex cloud account was used. The production build passes, but nobody has signed in to a hosted copy.
- **Several real people at once.** Conflicting edits are refused, and that is tested, but only with simulated users.
- **A real phone.** The customer's pages were opened over Wi-Fi at phone size, in Safari's engine and in Chrome, but not on a phone itself.

## Evidence

- Public records only. Internal tools, budgets, vendors and buying intent are unknown until someone asks.
- More than one in four detected workflows is a false alarm. See [EVALUATION.md](EVALUATION.md).
- Grant and trial names are matched strictly, so variants such as "Merck Sharp & Dohme" or "University of Michigan at Ann Arbor" are missed. This lowers coverage but doesn't add wrong data.
- Whether a company still operates isn't checked automatically. Exscientia was corrected by hand, and others may be out of date. Some acquired or closed companies were left out from memory, not from a source.
- Many contacts are paper authors who may have moved. Check before writing.
- Duplicate detection misses many trading names that differ from the legal name.
- The snapshot is from 2026-12-25 and doesn't refresh itself. Run `bun run snapshot`, or research an organization live.
- Open jobs can be seen for 87 of the 190 organizations. The rest have no careers page, or one that can't be read automatically.
- Jobs are matched by title, so one with an unusual title is missed. Very large boards are searched by topic or read in part, and the app says when a list may be incomplete.
- Teams are worked out from who publishes together, so they are a good guess, not an org chart. Teams that don't publish are missed, people may have moved, and only the newest 200 papers are read. [How well it works](DATA_SOURCES.md#other-teams).
- The agent that picks demos opens at most 24 papers and misses about three in ten good matches in the ones it reads, for example a receptor it doesn't know is a GPCR. It can also misjudge a paper. Read the sentence before sending the link or the video. [How well it works](EVALUATION.md#the-agent-that-picks-a-demo).
- Without an AI model, demos are picked by the words in titles, abstracts and grants. A paper that uses another name for the same thing is missed, and a passing mention can count.
- Mirror Physics can change or remove a demo at any time. The links were last opened on 2026-12-30, and nothing checks them automatically. A video you already downloaded keeps the old picture. Retrosynthesis and free energy have no public demo yet.
- Estimated hours and dollars start from example numbers, not evidence. They mean something only after a team gives its own, and the share of time Axon removes needs a pilot to measure. The demo video shows the same estimate with the same label.
- The demo video quotes public sources word for word, but many are papers with an author at the organization. That doesn't prove the work is done in-house. Check the quotes before sharing it.
- The Axon results in the video are Mirror Physics' own published tests, each with its limit on screen. None compares Axon with work done by hand.
- Pilot results are marked by people, because the app isn't connected to Axon. It can't check that an answer was really right, or that the questions weren't seen beforehand.
- A customer somewhere else can't open their page or their feedback page until the app is online. Until then the links work on this computer and on phones on the same Wi-Fi, and the app says so next to each link. Some networks, often guest and hotel ones, keep devices apart. Phones may mark the page as not secure, because the local link is plain http.
- Anyone with the link to one of these pages can open it and answer. Neither asks for a name, so the app can't tell who answered. "Opened" counts devices, not people.
- The helper on the customer's page knows only what Mirror Physics' pages said on 2026-12-30, and nothing checks them automatically. It can misread a question and give a true answer to a different one. [How often](EVALUATION.md#the-helper-on-a-customers-page).
- Mirror Physics publishes no prices and no rules for moving from one step of its plan to the next. The list of what a customer needs is ours, and the app says so.
- Field notes count two requests as the same only when the words match. The app offers earlier requests to pick from, but it won't spot the same idea in different words.

## Technical

- OpenAlex limits daily requests without a key. That is enough to research about 200 organizations live (measured: about 5 of 1,000 daily credits each). When they run out, live research continues with a warning, and the demo is picked from the evidence already stored. A key needs an email registration.
- The small model needs about 4 GB of memory and about two minutes for each organization, measured on a Mac with 16 GB. The first check after a break is slower, because the model leaves memory after five idle minutes. A hosted copy can't reach it, so that one needs an Anthropic key or falls back to the rules.
- Websites that redirect to another domain, block automated readers or need JavaScript can't be read.
- Hostnames are checked before fetching, but not the address they resolve to, so a public name pointed at a private address isn't caught (DNS rebinding). Run a hosted copy where it can't reach internal services.
- Nothing slows down repeated requests to a customer's pages. The links can't be guessed, a feedback page takes at most 20 answers, and a company page at most 100 visitors and 60 questions. Put a rate limit in front of a hosted copy.
- The local Convex backend listens on the network, which is its default. It answers nobody without the sign-in, which only this computer can get, except on the customers' private pages.
- There's no scheduled refresh, notification or CRM integration. A customer's question waits on Overview until you look.
- Clerk warns that `createRouteMatcher`, used in `proxy.ts`, is deprecated. It works in the pinned version.
- The demo video saves as MP4 in about 15 seconds in Chrome and in Safari's engine. Firefox saves WebM instead and takes about as long as the video, two minutes.
- The directory is designed for hundreds of organizations, not tens of thousands.
