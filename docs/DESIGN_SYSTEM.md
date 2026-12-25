# Design system

A light, neutral workspace styled after the look of mirrorphysics.com, built on the original Growth Studio components. Tokens are in `app/globals.css` and `app/design.css`; use them instead of raw colors.

## Principles

- Open layouts, dividers and tables first. Use a card only for a group that needs one.
- White canvas, `#f7f7f7` for the sidebar and quiet panels, one-pixel `#ebebeb` lines, almost no shadows.
- Black (`--action`) is for the main button, the brand mark and the current tab. Buttons are pills.
- Blue (`--accent`) is for links, scores, meters and focus. Grey marks the selected menu item or filter. Orange appears only in the landing page artwork.
- Show what a person needs to decide by default. Put methods, hashes and raw fields behind a disclosure.
- State a caveat once, where it matters.
- Six pages, six workspace tabs. Before adding a page, look for the one it belongs in.
- Long lists show the first five and a "Show all" button. Sources, opportunities and drafts fold, with the first one open.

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

- Type is Figtree (open license, bundled from `@fontsource-variable/figtree`) and Geist Mono. Headings are weight 500, with tabular figures for numbers.
- Below 860px the sidebar becomes a top bar. Wide tables scroll inside their own container and never widen the page.
- One h1 per page, headings in order, visible focus, and a label on every control. The browser tests run axe on the main pages.
- Filters and tabs live in the URL, so a view can be linked and survives a refresh.

## What is not copied

The style is matched; Mirror Physics' logo, wordmark, illustrations, page copy and private font file are not used. The hexagon artwork is drawn by `app/_components/HexField.tsx`. Keep the "Not a Mirror Physics product" notices visible on the landing, sign-in and studio pages, because the resemblance makes them more important.
