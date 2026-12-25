# Remediation pass before the final release gate

> **Historical record (MVP build, December 2026).** Kept unchanged below. Behavior, scoring and counts described here may have been superseded by V2; see [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

Branch `feat/phase-1b-foundation`. No dependency, schema, data or backend-policy change.

## P0: Agent activity "Too many re-renders"
Root cause: `app/(app)/activity/page.tsx` (from `ce02fb2`) built a new `requests` object on every
render and passed it to Convex `useQueries`. `useQueries` memoizes its subscription on that object's
identity and calls `setState` during render when the subscription changes, so every render created a
new subscription and re-rendered: an infinite loop. Not related to the motion hooks.
Fix: the requests are memoized on the (referentially stable) approvals from `workspaceViews.activity`
inside the new `ActivityLive` component. `useQueries` is used nowhere else in `app/`.
Regression test: `e2e/activity-live.spec.ts` against the fixture route `/dev-preview/activity-live`
(no backend). Verified red without the memo (`Too many re-renders`) and green with it.

## P1: navigation latency
Measured on a fixture dev server (sidebar click to content fully visible): first visit to a route
0.8 to 1.8 s (Next dev route compilation); warm 250 to 310 ms without animation, 400 to 490 ms with the
200 ms page entrance. Convex query time was not the cause (CLI timings were dominated by about 2.8 s of
CLI start-up; marginal query cost under 0.3 s). Changes: page entrance 200 to 160 ms (still within the
150 to 250 ms motion spec; content is visible and interactive throughout); organization page
subscribes to its three secondary queries in parallel with `organizations.get` instead of after it
(removes a serial round trip; same queries and arguments, shared by Convex, authorization unchanged).
Limits: authentication cost and production-build navigation could not be measured (Clerk blocks
unauthenticated browser access; `/dev-preview` is 404 in production builds).

## P2: introduction
The overlay was triggered by a pre-paint script at the first document load, so it ran (and ended)
behind sign-in or loading screens and consumed the once-per-session flag. It now starts when the signed-in
shell mounts (`playIntroOnce` in a layout effect, key `gs-intro-v2`), still once per tab session,
CSS-only, pointer-events none, skipped for reduced motion, no timers. The inline script and
`suppressHydrationWarning` on `<html>` are removed. Not verifiable without a Clerk session.

## P3: organization tabs
Overview, Research, Opportunities, Outreach are numbered 1 to 4 with connectors (CSS counters; link
text, accessible names, routes and `?tab=` deep links unchanged); the active stage uses the accent;
Activity sits apart as an audit view. No completion state, percentage or gate.

## P4: Overview
Top opportunities is a full-width panel below both columns, one compact row per opportunity.
