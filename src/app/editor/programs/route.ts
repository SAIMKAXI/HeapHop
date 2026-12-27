// The Editor's own programs, kept with the account: GET lists them, PUT saves one, DELETE removes
// one. The proxy has already refused visitors who may not use the Editor; this checks again.
// A route rather than a server action, because the last save is sent while the page is closing.
import { NextResponse, type NextRequest } from "next/server";
import { PROGRAM_ID, readProgramSave } from "@/core/saved-programs";
import { MAX_SOURCE_CHARS } from "@/core/types";
import { deleteProgram, savedPrograms, saveProgram } from "@/server/saved-programs";
import { getViewer, staffNeedsMfa } from "@/server/session";

export const dynamic = "force-dynamic";

const answer = (status: number, body: object) => NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });
const FAILED = () => answer(503, { error: "unavailable" });
/** Room for the longest program with every character escaped, and nothing much larger. */
const MAX_BODY = MAX_SOURCE_CHARS * 6 + 1000;

async function allowed(): Promise<boolean> {
  const viewer = await getViewer();
  return Boolean(viewer?.mfaDone && !viewer.mustChangePassword && !staffNeedsMfa(viewer));
}

/** The JSON sent by this site's own pages; undefined for another site's request (CSRF) or bad JSON. */
async function ownBody(request: NextRequest): Promise<unknown> {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) return undefined;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return undefined;
  const text = await request.text();
  if (text.length > MAX_BODY) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

export async function GET() {
  if (!(await allowed())) return answer(403, { error: "forbidden" });
  const programs = await savedPrograms();
  return programs ? answer(200, { programs }) : FAILED();
}

export async function PUT(request: NextRequest) {
  if (!(await allowed())) return answer(403, { error: "forbidden" });
  const program = readProgramSave(await ownBody(request));
  if (!program) return answer(400, { error: "invalid" });
  const result = await saveProgram(program);
  if (!result) return FAILED();
  if (result.kind === "saved") return answer(200, { version: result.version });
  return answer(result.kind === "stale" ? 409 : 507, { error: result.kind });
}

export async function DELETE(request: NextRequest) {
  if (!(await allowed())) return answer(403, { error: "forbidden" });
  const body = await ownBody(request) as { id?: unknown } | undefined;
  if (typeof body?.id !== "string" || !PROGRAM_ID.test(body.id)) return answer(400, { error: "invalid" });
  return (await deleteProgram(body.id)) ? answer(200, {}) : FAILED();
}
