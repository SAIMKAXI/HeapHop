// Runner: sends a program to the Worker and waits for its trace, with a time limit.
// It never interprets anything itself.
import { DEFAULT_LIMITS, type RunLimits, type RunResult } from "@/core/types";
import { TraceCache } from "./cache";
import { PROTOCOL_VERSION, type WorkerLike, type WorkerMessage } from "./protocol";

export interface RunnerOptions {
  /**
   * Wall-clock limit for one run, counted from when the Worker has loaded (so downloading the
   * interpreter on a slow connection never counts). The Worker is killed when it is exceeded.
   */
  timeoutMs?: number;
  /** How long to wait for the Worker's script to download and load before saying so. */
  loadTimeoutMs?: number;
  cache?: TraceCache;
}

export interface RunOptions {
  limits?: RunLimits;
  /** Everything the program will read with cin, in order. */
  input?: string;
  /** Skip the cache (used by benchmarks). */
  fresh?: boolean;
  /** Narrow feature switches requested by the caller, never a replacement for worker capabilities. */
  features?: { stdList?: boolean };
}

interface Pending {
  id: number;
  code: string;
  input: string;
  limits: RunLimits;
  features?: { stdList?: boolean };
  resolve: (result: RunResult) => void;
  timer?: ReturnType<typeof setTimeout>;
}

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_LOAD_TIMEOUT_MS = 30000;

export class Runner {
  private worker: WorkerLike | null = null;
  /** True once the current Worker has said its script loaded. */
  private ready = false;
  private pending: Pending | null = null;
  private nextId = 1;
  private timeoutMs: number;
  private loadTimeoutMs: number;
  private cache: TraceCache;

  constructor(
    private createWorker: () => WorkerLike,
    options: RunnerOptions = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.loadTimeoutMs = options.loadTimeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;
    this.cache = options.cache ?? new TraceCache();
  }

  /** Interpret `code` in the Worker. Always resolves; problems come back as `{ ok: false }`. */
  run(code: string, options: RunOptions = {}): Promise<RunResult> {
    const limits = options.limits ?? DEFAULT_LIMITS;
    const input = options.input ?? "";
    const features = options.features;
    if (!options.fresh) {
      const hit = this.cache.get(code, limits, input, features);
      if (hit) return Promise.resolve(hit);
    }
    // Only one run at a time: a newer run replaces one that is still going.
    if (this.pending) {
      this.finish({ ok: false, error: { kind: "cancelled", message: "A newer run replaced this one." } }, true);
    }

    return new Promise<RunResult>((resolve) => {
      const id = this.nextId++;
      const p: Pending = { id, code, input, limits, features, resolve };
      this.pending = p;

      try {
        const worker = this.ensureWorker();
        this.armTimer(p);
        worker.postMessage({ v: PROTOCOL_VERSION, id, type: "run", code, input, limits, features });
      } catch (e) {
        this.finish({ ok: false, error: { kind: "internal", message: `HeapHop could not start its worker: ${e instanceof Error ? e.message : String(e)}` } }, true);
      }
    });
  }

  /** Stop the Worker and drop any run in progress. */
  dispose() {
    if (this.pending) this.finish({ ok: false, error: { kind: "cancelled", message: "The run was cancelled." } }, true);
    this.killWorker();
  }

  /**
   * While the Worker is still downloading, wait for it (that is the connection, not the program);
   * once it is ready, give the program its time limit.
   */
  private armTimer(p: Pending) {
    clearTimeout(p.timer);
    if (this.ready) {
      p.timer = setTimeout(() => {
        if (this.pending !== p) return;
        const seconds = Math.round(this.timeoutMs / 100) / 10;
        this.finish({
          ok: false,
          error: {
            kind: "timeout",
            message: `The program ran for more than ${seconds} seconds, so HeapHop stopped it. It may be stuck in a loop.`,
          },
        }, true);
      }, this.timeoutMs);
    } else {
      p.timer = setTimeout(() => {
        if (this.pending !== p) return;
        // Keep the Worker: it is still downloading, and the next run can use it.
        this.finish({
          ok: false,
          error: {
            kind: "internal",
            message: "HeapHop is still loading. Your internet connection may be slow: wait a moment, then run the program again.",
          },
        }, false);
      }, this.loadTimeoutMs);
    }
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    this.ready = false;
    const worker = this.createWorker();
    worker.onmessage = (event) => this.onMessage(event.data);
    worker.onerror = () => {
      this.finish({ ok: false, error: { kind: "internal", message: "HeapHop's worker stopped unexpectedly. Run the program again." } }, true);
    };
    this.worker = worker;
    return worker;
  }

  private onMessage(message: WorkerMessage) {
    if (message.v !== PROTOCOL_VERSION) {
      if (this.pending) this.finish({ ok: false, error: { kind: "internal", message: "HeapHop was updated while this page was open. Reload the page and run again." } }, true);
      return;
    }
    if (message.type === "ready") {
      this.ready = true;
      if (this.pending) this.armTimer(this.pending); // the program's clock starts now
      return;
    }
    if (!this.pending || message.id !== this.pending.id) return; // answer to a run we gave up on
    this.finish(message.result, false);
  }

  /** Settle the current run. `kill` discards the Worker, which is the only way to stop a busy one. */
  private finish(result: RunResult, kill: boolean) {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    clearTimeout(p.timer);
    if (kill) this.killWorker();
    this.cache.set(p.code, p.limits, result, p.input, p.features);
    p.resolve(result);
  }

  private killWorker() {
    if (!this.worker) return;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
    this.worker = null;
    this.ready = false;
  }
}
