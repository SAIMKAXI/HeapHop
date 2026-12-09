import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

type Result = { ok: boolean; code?: string };
const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function reply(result: Result, status = 200) {
  return new Response(JSON.stringify(result), { status, headers: HEADERS });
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
function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply({ ok: false, code: "method_not_allowed" }, 405);
  const tokenMatch = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  const accessToken = tokenMatch?.[1];
  if (!accessToken) return reply({ ok: false, code: "unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = readDefaultKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const secretKey = readDefaultKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("[admin-delete-teacher] Supabase runtime keys are unavailable.");
    return reply({ ok: false, code: "server_configuration" }, 500);
  }

  let body: unknown;
  try { body = await request.json(); } catch { return reply({ ok: false, code: "invalid_request" }, 400); }
  const input = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const targetId = input.targetId;
  const confirmEmail = input.confirmEmail;
  if (typeof targetId !== "string" || !UUID.test(targetId) ||
      typeof confirmEmail !== "string" || !confirmEmail.trim() || confirmEmail.length > 254) {
    return reply({ ok: false, code: "invalid_request" }, 400);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) return reply({ ok: false, code: "unauthorized" }, 401);

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: caller, error: callerError } = await admin.from("profiles")
    .select("role, disabled").eq("id", userData.user.id).maybeSingle();
  if (callerError) {
    console.error("[admin-delete-teacher] caller-check:", callerError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (!caller || caller.role !== "admin" || caller.disabled || targetId === userData.user.id) {
    return reply({ ok: false, code: "forbidden" }, 403);
  }

  const { data: target, error: targetError } = await admin.from("profiles")
    .select("email, role, disabled").eq("id", targetId).maybeSingle();
  if (targetError) {
    console.error("[admin-delete-teacher] target-check:", targetError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (!target || target.role !== "teacher") return reply({ ok: false, code: "teacher_not_found" }, 404);
  if (confirmEmail.trim().toLowerCase() !== target.email.toLowerCase()) {
    return reply({ ok: false, code: "email_mismatch" }, 400);
  }

  const bucketDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`adminDeleteTeacher:${userData.user.id}`));
  const { data: allowed, error: rateError } = await admin.rpc("rate_limit_hit", {
    p_key: toHex(bucketDigest), p_max: 5, p_window_seconds: 3600,
  });
  if (rateError) {
    console.error("[admin-delete-teacher] rate-limit:", rateError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (allowed !== true) return reply({ ok: false, code: "rate_limited" }, 429);

  // Disable the profile before touching Storage so any concurrent teacher requests fail RLS.
  if (!target.disabled) {
    const { error: disableError } = await admin.from("profiles")
      .update({ disabled: true }).eq("id", targetId);
    if (disableError) {
      console.error("[admin-delete-teacher] disable:", disableError.code ?? "error");
      return reply({ ok: false, code: "server_error" }, 500);
    }
  }

  // A user cannot be deleted while they still own Storage objects. Remove each page
  // through the Storage API (not direct SQL against storage.objects) before deleting Auth.
  // The CMS path contract is exactly <teacher UUID>/<material UUID>.<extension>.
  let completed = false;
  for (let batch = 0; batch < 1000; batch += 1) {
    const { data: objects, error: listError } = await admin.storage
      .from("teacher-materials")
      .list(targetId, { limit: 100, offset: 0, sortBy: { column: "name", order: "asc" } });
    if (listError) {
      console.error("[admin-delete-teacher] storage-list:", listError.name ?? "error");
      return reply({ ok: false, code: "storage_cleanup_failed" }, 503);
    }
    const files = (objects ?? []).filter((object) => typeof object.id === "string" && object.name);
    if (files.length === 0) {
      if ((objects ?? []).length > 0) {
        console.error("[admin-delete-teacher] storage-unexpected-entry");
        return reply({ ok: false, code: "storage_cleanup_failed" }, 503);
      }
      completed = true;
      break;
    }
    const paths = files.map((object) => `${targetId}/${object.name}`);
    const { error: removeError } = await admin.storage.from("teacher-materials").remove(paths);
    if (removeError) {
      console.error("[admin-delete-teacher] storage-remove:", removeError.name ?? "error");
      return reply({ ok: false, code: "storage_cleanup_failed" }, 503);
    }
  }
  if (!completed) {
    console.error("[admin-delete-teacher] storage-cleanup-limit");
    return reply({ ok: false, code: "storage_cleanup_failed" }, 503);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError) {
    console.error("[admin-delete-teacher] auth-delete:", deleteError.code ?? "error");
    // Keep the profile disabled. The admin can retry after reviewing the deletion error.
    return reply({ ok: false, code: "auth_delete_failed" }, 503);
  }
  return reply({ ok: true });
});
