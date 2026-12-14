import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { rateLimitBucket } from "../_shared/rate-limit.ts";
import { tokenAal } from "../_shared/session.ts";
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
  const receiverId = input.receiverId;
  // With no other active teacher to receive the content, the admin may delete everything instead.
  const deleteEverything = input.deleteEverything === true && receiverId === undefined;
  if (typeof targetId !== "string" || !UUID.test(targetId) ||
      (!deleteEverything && (typeof receiverId !== "string" || !UUID.test(receiverId) || receiverId === targetId)) ||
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
  // Admins must hold a two-factor (aal2) session, matching the database's private.is_admin().
  if (tokenAal(accessToken) !== "aal2") return reply({ ok: false, code: "mfa_required" }, 403);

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

  if (deleteEverything) {
    // Allowed only when nobody could receive the content.
    const { count, error: othersError } = await admin.from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "teacher").eq("disabled", false).neq("id", targetId);
    if (othersError) {
      console.error("[admin-delete-teacher] other-teachers:", othersError.code ?? "error");
      return reply({ ok: false, code: "server_error" }, 500);
    }
    if ((count ?? 0) > 0) return reply({ ok: false, code: "receiver_required" }, 400);
  } else {
    // The departing teacher's classrooms (with their students), lessons and files go to this
    // active teacher before anything is deleted.
    const { data: receiver, error: receiverError } = await admin.from("profiles")
      .select("role, disabled").eq("id", receiverId).maybeSingle();
    if (receiverError) {
      console.error("[admin-delete-teacher] receiver-check:", receiverError.code ?? "error");
      return reply({ ok: false, code: "server_error" }, 500);
    }
    if (!receiver || receiver.role !== "teacher" || receiver.disabled) {
      return reply({ ok: false, code: "receiver_invalid" }, 400);
    }
  }

  const bucket = await rateLimitBucket(secretKey, "adminDeleteTeacher", userData.user.id);
  const { data: allowed, error: rateError } = await admin.rpc("rate_limit_hit", {
    p_key: bucket, p_max: 5, p_window_seconds: 3600,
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

  // Move classrooms and lessons in one database call. Re-running after a partial failure is safe:
  // anything already moved no longer belongs to the departing teacher. When everything is being
  // deleted, nothing moves: deleting the Auth user below removes the classrooms, lessons and file
  // rows with it, and the Storage clean-up removes the files.
  const { error: transferError } = deleteEverything ? { error: null } : await admin.rpc("admin_transfer_teacher_records", {
    p_source: targetId, p_receiver: receiverId, p_actor: userData.user.id,
  });
  if (transferError) {
    console.error("[admin-delete-teacher] transfer-records:", transferError.code ?? "error");
    return reply({ ok: false, code: "transfer_failed" }, 503);
  }

  // Move each file into the receiving teacher's folder, then point its row at the new path.
  const { data: materials, error: materialsError } = deleteEverything ? { data: [], error: null } : await admin.from("teacher_materials")
    .select("id, file_extension").eq("teacher_id", targetId);
  if (materialsError) {
    console.error("[admin-delete-teacher] transfer-list:", materialsError.code ?? "error");
    return reply({ ok: false, code: "transfer_failed" }, 503);
  }
  for (const material of materials ?? []) {
    const name = `${material.id}.${material.file_extension}`;
    const { error: moveError } = await admin.storage.from("teacher-materials")
      .move(`${targetId}/${name}`, `${receiverId}/${name}`);
    if (moveError) {
      // A retry after an earlier partial run finds the object already in the receiver's folder.
      const { data: existing, error: lookupError } = await admin.storage.from("teacher-materials")
        .list(receiverId, { limit: 1, search: name });
      if (lookupError || !(existing ?? []).some((object) => object.name === name)) {
        console.error("[admin-delete-teacher] transfer-move:", moveError.name ?? "error");
        return reply({ ok: false, code: "transfer_failed" }, 503);
      }
    }
    const { error: reassignError } = await admin.rpc("admin_reassign_teacher_material", {
      p_material_id: material.id, p_receiver: receiverId,
    });
    if (reassignError) {
      console.error("[admin-delete-teacher] transfer-reassign:", reassignError.code ?? "error");
      return reply({ ok: false, code: "transfer_failed" }, 503);
    }
  }

  // Every tracked file has moved; this removes only untracked leftovers in the old folder.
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

  const { error: auditError } = await admin.rpc("service_write_audit", {
    p_actor: userData.user.id, p_action: "teacher.deleted", p_target_type: "account",
    p_target_id: targetId, p_details: deleteEverything ? { email: target.email, content: "deleted" } : { email: target.email, content_to: receiverId },
  });
  if (auditError) console.error("[admin-delete-teacher] audit:", auditError.code ?? "error");

  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError) {
    console.error("[admin-delete-teacher] auth-delete:", deleteError.code ?? "error");
    // Keep the profile disabled. The admin can retry after reviewing the deletion error.
    return reply({ ok: false, code: "auth_delete_failed" }, 503);
  }
  return reply({ ok: true });
});
