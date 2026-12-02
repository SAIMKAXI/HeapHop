// The Web Worker entry point. The student's program is interpreted here, off the
// page's main thread, so a long run can never freeze the interface.
import { serveRuns, type WorkerScope } from "./serve";

serveRuns(self as unknown as WorkerScope);
