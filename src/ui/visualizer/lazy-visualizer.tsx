"use client";

import { lazy, Suspense, type ComponentProps } from "react";

/**
 * Keep the memory visualizer, canvas, inspector, playback and robot code in
 * a separate client chunk. React loads it only when a trace is ready to show.
 * This UI-layer component stays framework-agnostic (no Next.js import).
 */
const Visualizer = lazy(async () => {
  const visualizerModule = await import("./visualizer");
  return { default: visualizerModule.Visualizer };
});

type VisualizerProps = ComponentProps<typeof Visualizer>;

export function LazyVisualizer(props: VisualizerProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground" role="status">
          Loading the memory view…
        </div>
      }
    >
      <Visualizer {...props} />
    </Suspense>
  );
}
