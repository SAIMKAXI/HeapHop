// Messages between the page and the interpreter Worker.
// Both sides check `v`, so a stale cached worker script can never be misread.
import type { RunLimits, RunResult } from "@/core/types";

export const PROTOCOL_VERSION = 4;

export interface RunRequest {
  v: number;
  /** Echoed back in the response so the page can match answers to questions. */
  id: number;
  type: "run";
  code: string;
  /** Everything the program will read with cin. */
  input: string;
  limits: RunLimits;
  /** Opt-in features for a specific caller. The website Editor currently requests std::list only. */
  features?: { stdList?: boolean };
}

export interface RunResponse {
  v: number;
  id: number;
  type: "result";
  result: RunResult;
}

/**
 * Sent once, as soon as the Worker's script has downloaded and loaded. The page starts a run's time
 * limit only after this, so a slow connection is never mistaken for a program stuck in a loop.
 */
export interface ReadyMessage {
  v: number;
  type: "ready";
}

export type WorkerMessage = RunResponse | ReadyMessage;

/** The part of a Worker that the runner uses. A fake one stands in for it in tests. */
export interface WorkerLike {
  postMessage(message: RunRequest): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerMessage }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}
