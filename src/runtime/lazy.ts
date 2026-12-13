import type { RunResult } from "@/core/types";
import type { RunOptions } from "./runner";

/**
 * Keep the interpreter orchestration out of route startup bundles.
 * The runtime and its worker are loaded only when a user actually runs a program.
 */
export async function runProgramOnDemand(code: string, options?: RunOptions): Promise<RunResult> {
  const { runProgram } = await import("./index");
  return runProgram(code, options);
}
