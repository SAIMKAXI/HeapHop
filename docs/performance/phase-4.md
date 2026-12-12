# Phase 4 — Route-level JavaScript budgets

**Status:** Implemented; initial CI comparison passed; follow-up landing split and persistent CI gate awaiting verification  \
**Base:** `perf/phase-3-editor-runtime` at `3d7e636efcd31ba0a37e621c564a452e97f39d0e`  \
**Fixed comparison baseline:** Phase 2 at `a3c5c3846e7d58a8db0c0a27f87e796b2c756230`  \
**Working branch:** `perf/phase-4-bundle-budget`

## Goal

Turn Phase 3's lazy-loading behavior into a repeatable, route-level measurement. The previous browser regression proved that the interpreter and visualizer were deferred, but it did not quantify the JavaScript payload delivered on first visit.

## Measurement

The report builds and measures the fixed Phase 2 baseline and the Phase 4 candidate independently. A fresh Chrome page is used for each route, browser cache is disabled, and the Editor/Learn session is supplied by the existing local fake-Supabase test harness.

Routes measured:

- `/` — public landing page
- `/editor` — signed-in student Editor
- `/learn` — signed-in student Learn page

For each route, the report records the number of Next.js JavaScript requests, encoded JS body bytes, transferred bytes, decoded bytes, largest individual chunk, and navigation timing. The encoded body size is the primary comparison metric; cache is disabled to prevent a warm-cache result from understating first-visit delivery.

## Budget and acceptance

- CI fails when any route's encoded JavaScript payload grows by more than **10%** against the fixed Phase 2 baseline.
- The skill's **200 KiB per-chunk** guidance is reported separately as an optimization target. It is not a hard gate until the actual HeapHop chunk graph has been measured.
- The Phase 3 lazy-loading E2E test and the full repository CI remain required.
- Phase 2 baseline SHA and candidate SHA are recorded in the JSON artifacts.
- No Production deployment, merge, Supabase changes, or user-facing feature changes are part of this phase.

## Initial measured result

The first successful comparison against the fixed Phase 2 baseline reported:

| Route | Phase 2 | Phase 4 | Change |
|---|---:|---:|---:|
| Landing `/` | 187.4 KiB | 185.6 KiB | −0.9% |
| Editor `/editor` | 203.6 KiB | 162.6 KiB | −20.1% |
| Learn `/learn` | 216.2 KiB | 174.2 KiB | −19.4% |

Largest individual chunk: 71.6 KiB. The 10% route regression guard passed. These figures describe the original Phase 4 candidate before the follow-up landing-page split below; rerun the comparison to establish the updated figures.

## Follow-up audit fixes

- The landing page now keeps the demo shell lightweight and dynamically imports its interpreter-facing visualizer only after the demo approaches the viewport.
- The route-budget workflow now runs for matching pushes to `main` and matching pull requests targeting `main`, as well as the isolated Phase 4 branch.
- The final follow-up CI and route-budget comparison must pass before merge.

## Change log

| File | Change |
|---|---|
| `src/ui/landing/live-demo.tsx` | Keeps only the observer and lightweight placeholder in the initial landing bundle; loads the demo player after visibility. |\n| `src/ui/landing/live-demo-player.tsx` | Holds the interpreter trace model, syntax view, memory canvas and playback UI in the deferred chunk. |\n| `scripts/bundle-report.mjs` | Added first-visit route measurement using cache-disabled Chrome and the existing local auth harness. |
| `scripts/compare-bundle-reports.mjs` | Added Phase 2 comparison, regression guard and workflow summary. |
| `.github/workflows/phase-4-bundle-budget.yml` | Builds the pinned Phase 2 baseline and candidate, measures each, compares and uploads JSON reports; now also gates matching pull requests to and pushes on `main`. |
| `docs/performance/phase-4.md` | Records measurement method, acceptance criteria and rollback scope. |
