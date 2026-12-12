# Phase 4 — Route-level JavaScript budgets

**Status:** Implemented; awaiting CI measurement  \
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

## Change log

| File | Change |
|---|---|
| `scripts/bundle-report.mjs` | Added first-visit route measurement using cache-disabled Chrome and the existing local auth harness. |
| `scripts/compare-bundle-reports.mjs` | Added Phase 2 comparison, regression guard and workflow summary. |
| `.github/workflows/phase-4-bundle-budget.yml` | Builds the pinned Phase 2 baseline and Phase 4 candidate, measures each, compares and uploads JSON reports. |
| `docs/performance/phase-4.md` | Records measurement method, acceptance criteria and rollback scope. |
