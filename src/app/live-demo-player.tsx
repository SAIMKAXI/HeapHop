"use client";

import { runProgram } from "@/runtime";
import { LiveDemoPlayer as LandingLiveDemoPlayer } from "@/ui/landing/live-demo-player";

// Keep the original landing-page experience: the live demo and its interpreter
// are included in the landing route and begin as soon as the page hydrates.
export function LiveDemoPlayer() {
  return <LandingLiveDemoPlayer run={runProgram} />;
}
