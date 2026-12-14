# Phase 3 — Defer the editor runtime and visualizer

**Status:** Complete — full CI and Phase 3 performance workflow passed on `3d7e636efcd31ba0a37e621c564a452e97f39d0e`  \
**Base:** `perf/phase-2-landing-optimization` at `a3c5c3846e7d58a8db0c0a27f87e796b2c756230`  \
**Working branch:** `perf/phase-3-editor-runtime`

## Goal

Keep the first render of the Editor, Learn pages, and landing-page demo free of interpreter orchestration and the full memory-visualizer UI. Load those modules only when the visitor reaches the action that needs them.

Phase 2 reduced the landing page's initial media and visualizer startup work. Phase 3 addresses the JavaScript dependency graph that remains eager even when those features are not yet being used.

## Scope

1. Load `@/runtime` through a small on-demand wrapper when a program is actually submitted.
2. Split the full `Visualizer` into a separate client chunk and load it only after a successful trace exists.
3. Apply the same runtime loading boundary to Editor, Learn and the landing-page demo.
4. Preserve runtime interfaces, execution behavior, navigation, lesson checkpoints and the VS Code standalone bundle.
5. Add a browser regression test proving the heavy chunks are absent on editor entry and arrive after a valid run.

## Acceptance checks

- The editor opens and remains usable without downloading the interpreter orchestration or visualizer chunks.
- A successful run loads the runtime and visualizer and displays the existing memory view.
- Syntax and unsupported-feature errors stay in the editor without loading the visualizer.
- Learn still resolves lessons and examples, and the landing demo still runs its existing program when activated.
- Full CI, E2E, and browser interaction benchmarks pass.
- No Production deployment or merge is performed as part of this phase.

## Change log

| File | Change |
|---|---|
| `src/runtime/lazy.ts` | Added on-demand runtime entry point. |
| `src/ui/visualizer/lazy-visualizer.tsx` | Added dynamic visualizer boundary. |
| `src/app/editor/page.tsx` | Switched editor to the on-demand runtime. |
| `src/ui/editor/editor-shell.tsx` | Defers visualizer until a successful run. |
| `src/app/learn/learn-client.tsx` | Switched Learn to the on-demand runtime. |
| `src/ui/learn/learn-shell.tsx` | Defers visualizer until a lesson trace exists. |
| `src/app/live-demo-player.tsx` | Defers interpreter orchestration for the landing demo. |
| `.github/workflows/editor-performance-baseline.yml` | Ran Phase 3 editor benchmarks on the Phase 3 branch (removed after the phase merged). |
| `tests/e2e/lazy-loading.test.mjs` | Added lazy-chunk browser regression. |
