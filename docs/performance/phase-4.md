# Phase 4 — Route-level JavaScript budgets

**Status:** Complete and merged to `main`; see the follow-up landing-experience correction below.  \
**Original Phase 4 candidate:** `6649dd72a907b560ab8334ef2ff8e2151cc23749`  \
**Fixed comparison baseline:** Phase 2 at `a3c5c3846e7d58a8db0c0a27f87e796b2c756230`  \
**Original working branch:** `perf/phase-4-bundle-budget`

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

## Original final Phase 4 measurement

The original Phase 4 candidate (`6649dd72a907b560ab8334ef2ff8e2151cc23749`) passed the route-budget workflow:

| Route | Phase 2 | Original final candidate | Change |
|---|---:|---:|---:|
| Landing `/` | 187.4 KiB | 161.0 KiB | −14.1% |
| Editor `/editor` | 203.6 KiB | 171.2 KiB | −15.9% |
| Learn `/learn` | 216.2 KiB | 182.7 KiB | −15.5% |

The largest individual candidate chunk was **71.6 KiB** on each measured route, below the 200 KiB optimization target. These figures describe the original Phase 4 implementation, before the landing-page eager-loading correction.

## Landing-page experience correction

The original landing-page deferral caused a visible regression: Byte's video waited for the full page load plus an additional 1.8 seconds, while the interpreter demo remained a placeholder until the visitor scrolled near it. That trade-off was not acceptable for the hero experience.

The follow-up correction restores the original first-visit behavior on the landing page only:

- Byte's active-theme video uses `preload="auto"` and `autoPlay`; the 1.8-second post-load delay is removed.
- The landing demo player, trace model, syntax renderer and memory canvas are eagerly included on the landing route.
- The landing interpreter starts as soon as the page hydrates, without requiring a scroll.
- The Editor and Learn routes keep their on-demand interpreter and lazy visualizer behavior.
- The reduced-motion preference and Byte's three-second pause between loops remain intact.

This intentionally trades some landing-route JavaScript efficiency for the original immediate experience. The post-correction route-budget run is the source of truth for the new landing bundle size and regression status.

## Change log

| File | Change |
|---|---|
| `src/app/live-demo-player.tsx` | Restores the landing route's static interpreter import and renders the real live demo player immediately. |
| `src/ui/landing/byte-hero.tsx` | Restores eager video preload/autoplay and removes the post-load delay while preserving reduced motion and replay pause. |
| `src/ui/landing/live-demo.tsx` | Removes the obsolete intersection-observer placeholder loader. |
| `src/ui/landing/live-demo-player.tsx` | Documents the eagerly loaded landing demo behavior. |
| `tests/e2e/lazy-loading.test.mjs` | Keeps Editor/Learn lazy-loading coverage and verifies the landing demo starts without scrolling. |
| `tests/e2e/byte-video.test.mjs` | Verifies Byte's eager preload/autoplay behavior and loop pause. |
| `docs/performance/phase-4.md` | Records the UX correction and separates original benchmark numbers from post-correction measurements. |
