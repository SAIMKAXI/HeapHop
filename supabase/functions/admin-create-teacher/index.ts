import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { tokenAal } from "../_shared/session.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { isSafeTeacherInviteRedirect, validateTeacherInvitePayload } from "./validation.ts";

type InviteResult = { ok: boolean; code?: string };

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function reply(result: InviteResult, status = 200): Response {
  return new Response(JSON.stringify(result), { status, headers: JSON_HEADERS });
}

function readDefaultKey(pluralName: string, legacyName: string): string | undefined {
  const raw = Deno.env.get(pluralName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.default === "string" && parsed.default.length > 0) return parsed.default;
    } catch {
      // Fall through to the legacy runtime key for older Supabase projects.
    }
  }
  return Deno.env.get(legacyName) || undefined;
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply({ ok: false, code: "method_not_allowed" }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  const accessToken = tokenMatch?.[1];
  if (!accessToken) return reply({ ok: false, code: "unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = readDefaultKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const secretKey = readDefaultKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("[admin-create-teacher] Supabase runtime keys are unavailable.");
    return reply({ ok: false, code: "server_configuration" });
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) return reply({ ok: false, code: "unauthorized" }, 401);

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role, disabled")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profileError) {
    console.error("[admin-create-teacher] profile-check:", profileError.code ?? "error");
    return reply({ ok: false, code: "server_error" });
  }
  if (!profile || profile.role !== "admin" || profile.disabled === true) {
    return reply({ ok: false, code: "forbidden" }, 403);
  }
  if (tokenAal(accessToken) !== "aal2") return reply({ ok: false, code: "mfa_required" }, 403);

  // Enforce a second rate limit inside the privileged endpoint, so direct authenticated
  // calls cannot bypass the limit applied by the Next.js server action.
  const bucketDigest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`adminCreateTeacher:${userData.user.id}`),
  );
  const { data: allowed, error: rateError } = await admin.rpc("rate_limit_hit", {
    p_key: toHex(bucketDigest),
    p_max: 5,
    p_window_seconds: 3600,
  });
  if (rateError) {
    console.error("[admin-create-teacher] rate-limit:", rateError.code ?? "error");
    return reply({ ok: false, code: "server_error" });
  }
  if (allowed !== true) return reply({ ok: false, code: "rate_limited" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ ok: false, code: "invalid_request" });
  }

  const values = validateTeacherInvitePayload(body);
  const redirectTo = body && typeof body === "object"
    ? (body as Record<string, unknown>).redirectTo
    : undefined;
  if (!values || !isSafeTeacherInviteRedirect(redirectTo)) {
    return reply({ ok: false, code: "invalid_request" });
  }

  // Refuse to invite anyone until the production CMS workspace schema is available.
  const { error: workspaceTableError } = await admin
    .from("teacher_workspaces")
    .select("id")
    .limit(1);
  if (workspaceTableError) {
    console.error("[admin-create-teacher] workspace-preflight:", workspaceTableError.code ?? "error");
    return reply({ ok: false, code: "workspace_not_ready" });
  }

  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("id")
    .eq("email", values.email)
    .maybeSingle();
  if (lookupError) {
    console.error("[admin-create-teacher] email-lookup:", lookupError.code ?? "error");
    return reply({ ok: false, code: "server_error" });
  }
  if (existing) return reply({ ok: false, code: "email_exists" });

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(values.email, {
    data: { full_name: values.fullName, university: values.university },
    redirectTo,
  });
  if (inviteError || !invited.user) {
    if (inviteError) {
      console.error(
        "[admin-create-teacher] invite:",
        inviteError.code ?? "error",
        inviteError.status ?? "-",
      );
    }
    if (inviteError?.status === 429 || inviteError?.code === "over_email_send_rate_limit") {
      return reply({ ok: false, code: "email_send_rate_limit" });
    }
    if (inviteError?.code === "user_already_exists" || inviteError?.status === 422) {
      return reply({ ok: false, code: "email_exists" });
    }
    return reply({ ok: false, code: "server_error" });
  }

  const teacherId = invited.user.id;
  const { data: promoted, error: promoteError } = await admin
    .from("profiles")
    .update({ role: "teacher" })
    .eq("id", teacherId)
    .select("id")
    .maybeSingle();

  if (promoteError || !promoted) {
    if (promoteError) console.error("[admin-create-teacher] promotion:", promoteError.code ?? "error");
    const { error: cleanupError } = await admin.auth.admin.deleteUser(teacherId);
    if (cleanupError) console.error("[admin-create-teacher] invite-cleanup:", cleanupError.code ?? "error");
    return reply({ ok: false, code: "server_error" });
  }

  // The profile trigger provisions the teacher's private workspace when the role is promoted.
  const { data: workspace, error: workspaceError } = await admin
    .from("teacher_workspaces")
    .select("id")
    .eq("teacher_id", teacherId)
    .maybeSingle();

  if (workspaceError || !workspace) {
    if (workspaceError) console.error("[admin-create-teacher] workspace-check:", workspaceError.code ?? "error");
    const { error: cleanupError } = await admin.auth.admin.deleteUser(teacherId);
    if (cleanupError) console.error("[admin-create-teacher] invite-cleanup:", cleanupError.code ?? "error");
    return reply({ ok: false, code: "server_error" });
  }

  return reply({ ok: true });
});
