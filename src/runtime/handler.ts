// What the Worker does with one request. A plain function so it can be unit tested
// without a Worker. Together with worker.ts this is the only code outside src/core that
// may import the interpreter (enforced by the boundary check).
import { run, type RunFeatures } from "@/core/interpreter";
import { clampLimits, DEFAULT_LIMITS, EXTENSION_LIMITS } from "@/core/types";
import { PROTOCOL_VERSION, type RunRequest, type RunResponse } from "./protocol";

/** Messages are checked, not trusted: anything that is not exactly a run request is refused. */
function isRunRequest(m: unknown): m is RunRequest {
  if (typeof m !== "object" || m === null) return false;
  const r = m as Record<string, unknown>;
  const requested = r.features;
  const validFeatures = requested === undefined || (
    typeof requested === "object" && requested !== null
    && Object.keys(requested).every((key) => key === "stdList")
    && ((requested as Record<string, unknown>).stdList === undefined
      || typeof (requested as Record<string, unknown>).stdList === "boolean")
  );
  return r.type === "run" && typeof r.code === "string" && typeof r.input === "string"
    && typeof r.limits === "object" && r.limits !== null && Number.isSafeInteger(r.id)
    && validFeatures;
}

/** `features` is fixed by the Worker entry: the website's passes none, the VS Code extension's turns on std::list. */
export function handle(request: RunRequest, features: RunFeatures = {}): RunResponse {
  const id = typeof request === "object" && request !== null && Number.isSafeInteger(request.id) ? request.id : -1;
  const reply = (result: RunResponse["result"]): RunResponse => ({ v: PROTOCOL_VERSION, id, type: "result", result });
  if (typeof request === "object" && request !== null && request.v !== PROTOCOL_VERSION) {
    return reply({
      ok: false,
      error: { kind: "internal", message: "HeapHop was updated while this page was open. Reload the page and run again." },
    });
  }
  if (!isRunRequest(request)) {
    return reply({ ok: false, error: { kind: "internal", message: "This is not a valid run request, so nothing was run." } });
  }
  // run() clamps the limits too; a page can lower them but never raise them.
  const ceiling = features.extended ? EXTENSION_LIMITS : DEFAULT_LIMITS;
  return reply(run(request.code, clampLimits(request.limits, ceiling), request.input, {
    ...features,
    stdList: features.stdList === true || request.features?.stdList === true,
  }));
}
