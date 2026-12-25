# Design system

A light workspace with a navy sidebar and colored accents. Its type and shapes follow the look of mirrorphysics.com, and it is built on the original Growth Studio components. Tokens are in `app/globals.css`, `app/design.css` and `app/color.css` (loaded last); use them instead of raw colors.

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

The four Overview totals use blue, amber, teal and violet only to tell them apart. Every hue sits beside a written name or number.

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
