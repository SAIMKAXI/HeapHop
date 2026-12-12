"use client";

import dynamic from "next/dynamic";

/**
 * The editor and Learn pages do not need the memory visualizer until a valid
 * trace exists. Keep its canvas, inspector, playback and robot code in a
 * separate client chunk until that point.
 */
export const LazyVisualizer = dynamic(
  () => import("./visualizer").then((module) => module.Visualizer),
  {
    loading: () => (
      <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground" role="status">
        Loading the memory view…
      </div>
    ),
  }
);
