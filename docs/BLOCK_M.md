# Block M: motion and interaction polish

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Static layouts, scoring, authorization, approvals, budget enforcement and the backend are unchanged. All motion lives in `app/motion.css` plus small client hooks, uses no dependency, and is gated on `@media screen and (prefers-reduced-motion: no-preference)` (so reduced-motion users and the printed or exported brief never animate).

- **Introduction.** A server-rendered lockup (existing mark, Geist wordmark, brand colors) on the canvas. A tiny pre-paint script sets `data-intro="play"` on `<html>` when `sessionStorage` has no `gs-intro`, so it plays once per browser-tab session, without a flash and without hydration mismatch (`suppressHydrationWarning` on `<html>`). CSS only, 880 ms, `pointer-events: none`; it never waits for data or authentication.
- **Page transitions.** Direct children of `main.content` fade in with 6 px upward movement (200 ms). Organization pages keep the header and tab bar still; only the section below them enters. Transforms and opacity only, so no layout shift and no remounting.
- **Data visualizations (500 ms).** `ScoreRing` arc, `Meter` (observed fit, evidence coverage, dimensions), the budget bar and the research ratio ring grow once on mount toward the real value and transition on later value changes. Unknown values are not drawn: a null ring has no arc and a null meter is width 0 with the hatched track. Animation is CSS on mount, so reactive query updates do not restart it.
- **Micro-interactions.** Button press, tab color/underline transitions, star scale, disclosure/row-menu/popover fades, evidence drawer slide. Confirmation feedback only after confirmed results: the organization shortlist star pulses after the mutation resolves (`useConfirmedPulse`); the Approved badge pulses only when the server begins reporting approval for a badge already on screen (`useChangePulse`).
- **Execution states.** Spinner on Run discovery, Confirm and run, and Generating draft while the mutation is in flight; an indeterminate bar under "Research is running" while a run is recorded as running. No percentages, stages or estimates were added.

## Limitations
- Escalate, save and dismiss in Discovery move the row to another tab, so no per-row success flourish was added there; their state change is the confirmation.
- Exits (drawer close, row removal) are not animated.
- `@property` ring animation needs a current Chromium, Safari or Firefox; elsewhere the ring simply appears at its value.
