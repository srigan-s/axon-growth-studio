# Known limitations

## Not tested

- **Model mode.** No Anthropic key was available. Parsing, budget and failure handling are tested without a real call.
- **Sixtyfour.** No key was available. The client follows the public documentation and is tested against stubbed replies, never the real service.
- **Clerk sign-in and hosting.** No Clerk or Convex cloud account was used. The production build passes, but nobody has signed in to a hosted copy.
- **Several real people at once.** Conflicting edits are refused, and that is tested, but only with simulated users.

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
- Demos are picked by the words in titles, abstracts and grants, so a paper that uses another name for the same thing is missed, and a passing mention can count. Read the sentence before sending the link or the video.
- Mirror Physics can change or remove a demo at any time. The links were last opened on 2026-12-30, and nothing checks them automatically. A video you already downloaded keeps the old picture. Retrosynthesis and free energy have no public demo yet.
- Estimated hours and dollars start from example numbers, not evidence. They mean something only after a team gives its own, and the share of time Axon removes needs a pilot to measure. The demo video shows the same estimate with the same label.
- The demo video quotes public sources word for word, but many are papers with an author at the organization. That doesn't prove the work is done in-house. Check the quotes before sharing it.
- The Axon results in the video are Mirror Physics' own published tests, each with its limit on screen. None compares Axon with work done by hand.
- Pilot results are marked by people, because the app isn't connected to Axon. It can't check that an answer was really right, or that the questions weren't seen beforehand.
- A feedback page opens only on the computer running the app until the app is online. The app says so next to the link.
- Anyone with the link to a feedback page can open it and answer. It doesn't ask for a name, so the app can't tell who answered.
- Field notes count two requests as the same only when the words match. The app offers earlier requests to pick from, but it won't spot the same idea in different words.

## Technical

- OpenAlex limits daily requests without a key. That is enough to research about 200 organizations live (measured: about 5 of 1,000 daily credits each). When they run out, live research continues with a warning, and the demo is picked from the evidence already stored. A key needs an email registration.
- Websites that redirect to another domain, block automated readers or need JavaScript can't be read.
- Hostnames are checked before fetching, but not the address they resolve to, so a public name pointed at a private address isn't caught (DNS rebinding). Run a hosted copy where it can't reach internal services.
- Nothing slows down repeated requests to a feedback page. Its token can't be guessed, and one link takes at most 20 answers. Put a rate limit in front of a hosted copy.
- There's no scheduled refresh, notification or CRM integration.
- Clerk warns that `createRouteMatcher`, used in `proxy.ts`, is deprecated. It works in the pinned version.
- The demo video saves as MP4 in about 15 seconds in Chrome and in Safari's engine. Firefox saves WebM instead and takes about as long as the video, two minutes.
- The directory is designed for hundreds of organizations, not tens of thousands.
