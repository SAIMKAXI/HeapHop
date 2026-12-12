/// <reference lib="deno.ns" />
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { rateLimitBucket } from "../_shared/rate-limit.ts";
import { tokenAal } from "../_shared/session.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { validateTeacherAccountPayload } from "../_shared/teacher-validation.ts";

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
    console.error("[admin-create-teacher-v2] Supabase runtime keys are unavailable.");
    return reply({ ok: false, code: "server_configuration" }, 500);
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
    console.error("[admin-create-teacher-v2] profile-check:", callerError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (!caller || caller.role !== "admin" || caller.disabled) return reply({ ok: false, code: "forbidden" }, 403);
  // Admins must hold a two-factor (aal2) session, matching the database's private.is_admin().
  if (tokenAal(accessToken) !== "aal2") return reply({ ok: false, code: "mfa_required" }, 403);

  const bucket = await rateLimitBucket(secretKey, "adminCreateTeacher", userData.user.id);
  const { data: allowed, error: rateError } = await admin.rpc("rate_limit_hit", {
    p_key: bucket, p_max: 5, p_window_seconds: 3600,
  });
  if (rateError) {
    console.error("[admin-create-teacher-v2] rate-limit:", rateError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (allowed !== true) return reply({ ok: false, code: "rate_limited" }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return reply({ ok: false, code: "invalid_request" }, 400); }
  const values = validateTeacherAccountPayload(body);
  if (!values) return reply({ ok: false, code: "invalid_request" }, 400);

  const { error: workspaceTableError } = await admin.from("teacher_workspaces").select("id").limit(1);
  if (workspaceTableError) {
    console.error("[admin-create-teacher-v2] workspace-preflight:", workspaceTableError.code ?? "error");
    return reply({ ok: false, code: "workspace_not_ready" }, 503);
  }
  const { data: existing, error: lookupError } = await admin.from("profiles")
    .select("id").eq("email", values.email).maybeSingle();
  if (lookupError) {
    console.error("[admin-create-teacher-v2] email-lookup:", lookupError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  if (existing) return reply({ ok: false, code: "email_exists" }, 409);

  // Auth stores only its password hash. No invitation or confirmation email is sent.
  // email_confirm marks the account as confirmed; the administrator must verify the address
  // against an official staff record before creating it.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: values.email,
    password: values.password,
    email_confirm: true,
    user_metadata: { full_name: values.fullName, university: values.university },
    app_metadata: { must_change_password: true },
  });
  if (createError || !created.user) {
    if (createError) console.error("[admin-create-teacher-v2] create-user:", createError.code ?? "error", createError.status ?? "-");
    if (createError?.code === "user_already_exists" || createError?.status === 422) return reply({ ok: false, code: "email_exists" }, 409);
    if (createError?.code === "weak_password") return reply({ ok: false, code: "weak_password" }, 400);
    return reply({ ok: false, code: "server_error" }, 500);
  }

  const teacherId = created.user.id;
  const { data: promoted, error: promoteError } = await admin.from("profiles")
    .update({ role: "teacher" }).eq("id", teacherId).select("id").maybeSingle();
  if (promoteError || !promoted) {
    if (promoteError) console.error("[admin-create-teacher-v2] promotion:", promoteError.code ?? "error");
    const { error: cleanupError } = await admin.auth.admin.deleteUser(teacherId);
    if (cleanupError) console.error("[admin-create-teacher-v2] create-cleanup:", cleanupError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }

  const { data: workspace, error: workspaceError } = await admin.from("teacher_workspaces")
    .select("id").eq("teacher_id", teacherId).maybeSingle();
  if (workspaceError || !workspace) {
    if (workspaceError) console.error("[admin-create-teacher-v2] workspace-check:", workspaceError.code ?? "error");
    const { error: cleanupError } = await admin.auth.admin.deleteUser(teacherId);
    if (cleanupError) console.error("[admin-create-teacher-v2] create-cleanup:", cleanupError.code ?? "error");
    return reply({ ok: false, code: "server_error" }, 500);
  }
  // Record who created the account. Failure here must not undo a created teacher.
  const { error: auditError } = await admin.rpc("service_write_audit", {
    p_actor: userData.user.id, p_action: "teacher.created", p_target_type: "account",
    p_target_id: teacherId, p_details: { email: values.email },
  });
  if (auditError) console.error("[admin-create-teacher-v2] audit:", auditError.code ?? "error");
  return reply({ ok: true });
});
