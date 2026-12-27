/// <reference lib="deno.ns" />
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const RULES = {
  signupIp: { max: 100, seconds: 3600 },
  signupEmail: { max: 5, seconds: 3600 },
  loginIp: { max: 100, seconds: 600 },
  loginEmail: { max: 8, seconds: 600 },
  mfaUser: { max: 10, seconds: 600 },
  passwordUser: { max: 5, seconds: 600 },
  resetIp: { max: 5, seconds: 3600 },
  resetEmail: { max: 3, seconds: 3600 },
  teacherPasswordChange: { max: 5, seconds: 3600 },
  adminDelete: { max: 10, seconds: 600 },
  adminCreateTeacher: { max: 5, seconds: 3600 },
  teacherCreateLesson: { max: 20, seconds: 3600 },
  teacherWriteLesson: { max: 60, seconds: 3600 },
  teacherDeleteLesson: { max: 10, seconds: 3600 },
  teacherRotateClassroomCode: { max: 15, seconds: 3600 },
  teacherShareLesson: { max: 30, seconds: 3600 },
  studentJoinClassroom: { max: 10, seconds: 3600 },
  teacherUploadMaterial: { max: 20, seconds: 3600 },
  teacherDeleteMaterial: { max: 10, seconds: 3600 },
  teacherShareMaterial: { max: 30, seconds: 3600 },
  teacherRemoveClassroomMember: { max: 20, seconds: 3600 },
  teacherCreateClassroom: { max: 10, seconds: 3600 },
  teacherUpdateClassroom: { max: 30, seconds: 3600 },
  teacherDecideJoinRequest: { max: 100, seconds: 3600 },
  studentCancelJoinRequest: { max: 20, seconds: 3600 },
} as const;

function reply(allowed: boolean, status = 200) {
  return new Response(JSON.stringify({ allowed }), { status, headers: HEADERS });
}

function readDefaultKey(pluralName: string, legacyName: string): string | undefined {
  const raw = Deno.env.get(pluralName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.default === "string" && parsed.default) return parsed.default;
    } catch { /* use the legacy environment name */ }
  }
  return Deno.env.get(legacyName) || undefined;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeHexEqual(left: string, right: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(left) || !/^[0-9a-f]{64}$/.test(right)) return false;
  let mismatch = 0;
  for (let i = 0; i < 64; i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply(false, 405);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return reply(false, 415);
  }

  const rateLimitSecret = Deno.env.get("RATE_LIMIT_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKey = readDefaultKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  if (!rateLimitSecret || rateLimitSecret.length < 32 || !supabaseUrl || !secretKey) {
    console.error("[rate-limit] Required server configuration is unavailable.");
    return reply(false, 503);
  }

  const rawBody = await readBoundedBody(request, 4096);
  if (!rawBody) return reply(false, 400);

  const timestamp = request.headers.get("x-heaphop-timestamp") ?? "";
  const signature = request.headers.get("x-heaphop-signature") ?? "";
  if (!/^\d{10}$/.test(timestamp)) return reply(false, 401);
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > 60) {
    return reply(false, 401);
  }

  const expected = await hmacHex(rateLimitSecret, `${timestamp}.${rawBody}`);
  if (!constantTimeHexEqual(signature, expected)) return reply(false, 401);

  let body: unknown;
  try { body = JSON.parse(rawBody); } catch { return reply(false, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(false, 400);
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).sort().join(",") !== "key,max,rule,seconds") return reply(false, 400);

  const { rule, key, max, seconds } = payload;
  const policy = typeof rule === "string" ? RULES[rule as keyof typeof RULES] : undefined;
  if (
    !policy ||
    typeof key !== "string" || !/^[0-9a-f]{64}$/.test(key) ||
    // A lower limit than listed is accepted, so this function can be deployed before the website
    // that uses a raised one. A higher limit or another window never is.
    typeof max !== "number" || !Number.isInteger(max) || max < 1 || max > policy.max || seconds !== policy.seconds
  ) return reply(false, 400);

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await admin.rpc("rate_limit_hit", {
    p_key: key,
    p_max: max,
    p_window_seconds: seconds,
  });
  if (error) {
    console.error("[rate-limit] Database request failed:", error.code ?? "error");
    return reply(false, 503);
  }
  return reply(data === true);
});
