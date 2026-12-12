"use client";

// Keep the landing-page demo shell small. Its interpreter orchestration, trace model,
// syntax renderer and memory canvas are loaded only after the demo approaches the viewport.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { RunFn } from "@/ui/editor/editor-shell";

const DeferredLiveDemo = lazy(async () => {
  const demoModule = await import("./live-demo-player");
  return { default: demoModule.LiveDemoPlayer };
});

export function LiveDemo({ run }: { run: RunFn }) {
  const host = useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (!element) return;

    if (typeof IntersectionObserver === "undefined") {
      const fallback = window.setTimeout(() => setShouldLoad(true), 0);
      return () => window.clearTimeout(fallback);
    }

    const lead = Math.round(window.innerHeight / 2);
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setShouldLoad(true);
        observer.disconnect();
      }
    }, { rootMargin: `0px 0px -${lead}px 0px` });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={host} data-live-demo-lazy>
      {shouldLoad ? (
        <Suspense fallback={
          <div className="rounded-2xl border-2 border-card-border bg-card px-4 py-8 text-center text-sm text-muted" role="status">
            Loading the live visualizer…
          </div>
        }>
          <DeferredLiveDemo run={run} />
        </Suspense>
      ) : (
        <figure className="overflow-hidden rounded-2xl border-2 border-card-border bg-card shadow-2xl shadow-accent/5">
          <div className="border-b border-card-border px-4 py-2.5 text-xs font-semibold text-muted-foreground">
            A three-node list, built, walked and freed
          </div>
          <div className="grid min-h-[220px] place-items-center bg-code-bg px-4 py-8 text-sm text-muted md:min-h-[380px]">
            The live visualizer starts when you reach it.
          </div>
          <figcaption className="min-h-[3.25rem] border-t border-card-border px-4 py-3 text-sm text-muted-foreground">
            Scroll to see a C++ program build, run and free a linked list.
          </figcaption>
        </figure>
      )}
    </div>
  );
}
