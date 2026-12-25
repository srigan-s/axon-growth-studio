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
- Estimated hours and dollars start from example numbers, not evidence. They mean something only after a team gives its own, and the share of time Axon removes needs a pilot to measure.

## Technical

- OpenAlex limits daily requests without a key. When they run out, live research continues with a warning. A key needs an email registration.
- Websites that redirect to another domain, block automated readers or need JavaScript can't be read.
- Hostnames are checked before fetching, but not the address they resolve to, so a public name pointed at a private address isn't caught (DNS rebinding). Run a hosted copy where it can't reach internal services.
- There's no scheduled refresh, notification or CRM integration.
- Clerk warns that `createRouteMatcher`, used in `proxy.ts`, is deprecated. It works in the pinned version.
- The directory is designed for hundreds of organizations, not tens of thousands.
