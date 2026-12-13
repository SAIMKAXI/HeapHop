# Phase 4 — Route-level JavaScript budgets

**Status:** Complete — full CI and route-budget workflow passed on `6649dd72a907b560ab8334ef2ff8e2151cc23749`  \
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
- The **200 KiB per-chunk** figure is reported as an optimization target and is not a hard gate; it is included to show whether individual chunks remain reasonably sized.
- The lazy-loading E2E tests and full repository CI remain required.
- Phase 2 baseline SHA and candidate SHA are recorded in the JSON artifacts.
- No Production deployment, Supabase changes, or Vercel deployment configuration changes are part of this phase.

## Initial Phase 4 measurement

The first successful comparison, before the final landing-page split, reported:

| Route | Phase 2 | Initial Phase 4 | Change |
|---|---:|---:|---:|
| Landing `/` | 187.4 KiB | 185.6 KiB | −0.9% |
| Editor `/editor` | 203.6 KiB | 162.6 KiB | −20.1% |
| Learn `/learn` | 216.2 KiB | 174.2 KiB | −19.4% |

## Final follow-up measurement

The final candidate (`6649dd72a907b560ab8334ef2ff8e2151cc23749`) was measured against the same fixed Phase 2 baseline. The Phase 4 route-budget workflow passed:

| Route | Phase 2 | Final candidate | Change |
|---|---:|---:|---:|
| Landing `/` | 187.4 KiB | 161.0 KiB | −14.1% |
| Editor `/editor` | 203.6 KiB | 171.2 KiB | −15.9% |
| Learn `/learn` | 216.2 KiB | 182.7 KiB | −15.5% |

The largest individual candidate chunk is **71.6 KiB** on each measured route, below the 200 KiB optimization target. All three routes pass the 10% regression guard.

## Follow-up audit fixes

- The landing page keeps a lightweight placeholder and dynamically imports the demo player, interpreter-facing trace model, syntax renderer and memory canvas only after the demo approaches the viewport.
- The route-budget workflow runs on matching pushes to `main` and matching pull requests targeting `main`, as well as on the isolated Phase 4 branch.
- The dedicated E2E regression verifies that the deferred player chunk is absent on initial landing-page entry and loads when the demo approaches view.
- Full repository CI and the route-budget comparison both passed on the final candidate.

## Change log

| File | Change |
|---|---|
| `src/ui/landing/live-demo.tsx` | Keeps only the observer and lightweight placeholder in the initial landing bundle; loads the demo player after visibility. |
| `src/ui/landing/live-demo-player.tsx` | Holds the interpreter trace model, syntax view, memory canvas and playback UI in the deferred chunk. |
| `tests/e2e/lazy-loading.test.mjs` | Verifies editor and landing-page lazy-loading boundaries. |
| `scripts/bundle-report.mjs` | Adds first-visit route measurement using cache-disabled Chrome and the existing local auth harness. |
| `scripts/compare-bundle-reports.mjs` | Adds Phase 2 comparison, regression guard and workflow summary. |
| `.github/workflows/phase-4-bundle-budget.yml` | Builds the pinned Phase 2 baseline and candidate, measures each, compares and uploads JSON reports; gates matching pull requests to and pushes on `main`. |
| `docs/performance/phase-4.md` | Records measurement method, final results, acceptance criteria and change log. |

## Landing experience correction

The first merged version deferred Byte's hero video until after the page load plus an additional 1.8-second timer, and deferred the landing live demo until it approached the viewport. That reduced initial JavaScript, but it changed the original landing-page experience and made its signature animations feel late.

The follow-up `fix/landing-immediate-experience` restores the pre-optimization behavior on the landing page only:

- Byte's active-theme video uses `autoPlay` and `preload="auto"`; its existing 3-second pause and replay behavior remain intact.
- The landing interpreter and visualizer are included in the initial landing route and the demo starts as soon as the client component mounts.
- Editor and Learn continue to load their interpreter and visualizer on demand.
- E2E tests now require the landing demo to become live without scrolling and verify immediate Byte autoplay.

This deliberately gives back the landing-only JavaScript reduction to preserve the experience. The target is the original Phase 2 landing payload, not a regression beyond the fixed 10% budget. Re-measure the candidate before merge.