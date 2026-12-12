"use client";

import { runProgramOnDemand } from "@/runtime/lazy";
import { LiveDemo } from "@/ui/landing/live-demo";

// The landing page is pre-rendered on the server; the demo runs its program in the Worker.
// Its interpreter orchestration is loaded only when the visible demo asks to run.
export function LiveDemoPlayer() {
  return <LiveDemo run={runProgramOnDemand} />;
}
