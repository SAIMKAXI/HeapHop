// The panel's Web Worker: the same interpreter as the website, in its extended mode (the STL,
// templates, exceptions and the rest, and up to 50,000 printed characters).
// The student's program runs here, off the panel's main thread, so a long run never
// freezes VS Code's panel.
import { serveRuns, type WorkerScope } from "@/runtime/serve";

serveRuns(self as unknown as WorkerScope, { extended: true });
