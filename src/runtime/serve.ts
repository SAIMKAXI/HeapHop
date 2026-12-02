// Shared by the website's Worker and the VS Code extension's Worker: answer each run request,
// and say "ready" as soon as this script has loaded, so the page starts its time limit only then.
import { handle } from "./handler";
import { PROTOCOL_VERSION, type RunRequest, type WorkerMessage } from "./protocol";

// The handler is the Worker's one door to the interpreter; take its feature flags from it.
type RunFeatures = NonNullable<Parameters<typeof handle>[1]>;

export interface WorkerScope {
  onmessage: ((event: MessageEvent<RunRequest>) => void) | null;
  postMessage(message: WorkerMessage): void;
}

export function serveRuns(scope: WorkerScope, features: RunFeatures = {}): void {
  scope.onmessage = (event) => {
    scope.postMessage(handle(event.data, features));
  };
  scope.postMessage({ v: PROTOCOL_VERSION, type: "ready" });
}
