# Design system

A warm dark workspace kept from the original Growth Studio. Tokens are in `app/globals.css` and `app/design.css`; use them instead of raw colors.

## Principles

- Open layouts, dividers and tables first. Use a card only for a group that needs one.
- Orange (`--accent`) marks the main action or the current item. Don't use it as decoration.
- Show what a person needs to decide by default. Put methods, hashes and raw fields behind a disclosure.
- State a caveat once, where it matters.

## Showing evidence honestly

- Fit always appears with coverage.
- Unknown is written as unknown. It is never an empty bar or a zero.
- Status is never shown by color alone.
- Facts, inferences and hypotheses carry visible labels.
- Every finding links to its source.

## Components

| File | Use |
|---|---|
| `app/_components/kit.tsx` | `PageHeader`, `Section`, `KpiStrip`, `ScoreRing`, `Meter`, `Drawer`, `Toast` |
| `app/_components/ui.tsx` | `Badge`, `Notice`, `EmptyState`, `Spinner` |
| `app/_components/studio.tsx` | `Fit`, `StatusBadge`, `OrgLink`, `External`, `Select`, `Segments`, and the `useTask` and `useUrlState` hooks |

## Layout and access

- Type is Geist Sans and Geist Mono, with tabular figures for numbers.
- Below 860px the sidebar becomes a top bar. Wide tables scroll inside their own container and never widen the page.
- One h1 per page, headings in order, visible focus, and a label on every control. The browser tests run axe on the main pages.
- Filters and tabs live in the URL, so a view can be linked and survives a refresh.
