import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { rateLimitBucket } from "../_shared/rate-limit.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { validateTeacherPassword } from "../_shared/teacher-validation.ts";

type Result = { ok: boolean; code?: string };
const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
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
Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply({ ok: false, code: "method_not_allowed" }, 405);
  const tokenMatch = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  const accessToken = tokenMatch?.[1];
  if (!accessToken) return reply({ ok: false, code: "unauthorized" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = readDefaultKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const secretKey = readDefaultKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("[teacher-password-change] Supabase runtime keys are unavailable.");
    return reply({ ok: false, code: "server_configuration" }, 500);
  }
  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
  const user = authData.user;
  if (authError || !user) return reply({ ok: false, code: "unauthorized" }, 401);
  if (user.app_metadata?.must_change_password !== true) return reply({ ok: false, code: "not_required" }, 403);

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("role, disabled").eq("id", user.id).maybeSingle();
  if (profileError) {
    console.error("[teacher-password-change] profile-check:", profileError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (!profile || profile.role !== "teacher" || profile.disabled) return reply({ ok: false, code: "forbidden" }, 403);

  const bucket = await rateLimitBucket(secretKey, "teacherPasswordChange", user.id);
  const { data: allowed, error: rateError } = await admin.rpc("rate_limit_hit", {
    p_key: bucket, p_max: 5, p_window_seconds: 3600,
  });
  if (rateError) {
    console.error("[teacher-password-change] rate-limit:", rateError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (allowed !== true) return reply({ ok: false, code: "rate_limited" }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return reply({ ok: false, code: "invalid_request" }, 400); }
  const password = body && typeof body === "object" ? (body as Record<string, unknown>).password : undefined;
  if (validateTeacherPassword(password, user.email ?? "")) return reply({ ok: false, code: "invalid_password" }, 400);

  // Revoke every refresh-token session before clearing the trusted gate.
  // Existing access JWTs retain must_change_password=true until expiry, so the RLS gate
  // continues to block CMS access during that short remaining lifetime.
  const { error: revokeError } = await admin.auth.admin.signOut(accessToken, "global");
  if (revokeError) {
    console.error("[teacher-password-change] session-revoke:", revokeError.code ?? "error");
    return reply({ ok: false, code: "session_revoke_failed" }, 503);
  }

  // Password update and trusted gate removal are one privileged Auth operation.
  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    password: password as string,
    app_metadata: { ...user.app_metadata, must_change_password: false },
  });
  if (updateError) {
    console.error("[teacher-password-change] update:", updateError.code ?? "error");
    if (updateError.code === "same_password") return reply({ ok: false, code: "same_password" }, 400);
    return reply({ ok: false, code: "server_error" }, 500);
  }
  const { error: auditError } = await admin.rpc("service_write_audit", {
    p_actor: user.id, p_action: "teacher.initial_password_changed", p_target_type: "account",
    p_target_id: user.id, p_details: {},
  });
  if (auditError) console.error("[teacher-password-change] audit:", auditError.code ?? "error");
  return reply({ ok: true });
});
