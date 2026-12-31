"use server";
// Admin actions. Every account operation checks the target role as well as the caller's role;
// database RPCs independently require an active administrator.
import { revalidatePath } from "next/cache";
import { requireViewer } from "../session";
import { serverSupabase } from "../supabase";
import { allow } from "../rate-limit";
import { cleanEmail, cleanName, cleanUniversity, isTotpCode, isUuid, passwordProblem } from "../validate";
import { isLeakedPassword, LEAKED_PASSWORD } from "../pwned";
import type { FormState } from "./auth";

const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const TEACHER_BROKEN = "Couldn't create the teacher account. Please check the server configuration and try again.";

export async function createTeacher(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") return { error: "Not allowed." };

  const fullName = cleanName(form.get("fullName"));
  const email = cleanEmail(form.get("email"));
  const university = cleanUniversity(form.get("university"));
  const password = form.get("initialPassword");
  const confirm = form.get("confirmInitialPassword");
  const fields: NonNullable<FormState["fields"]> = {};
  if (fullName.error) fields.fullName = fullName.error;
  if (email.error) fields.email = email.error;
  if (university.error) fields.university = university.error;
  const passwordError = passwordProblem(password, email.value);
  if (passwordError) fields.password = passwordError;
  if (confirm !== password) fields.confirm = "The two initial passwords don't match.";
  const values = { fullName: fullName.value, email: email.value, university: university.value };
  if (Object.keys(fields).length) return { fields, values };

  try {
    if (!(await allow("adminCreateTeacher", viewer.id))) return { error: TOO_MANY, values };
    if (await isLeakedPassword(password as string)) return { fields: { password: LEAKED_PASSWORD }, values };
    const supabase = await serverSupabase();
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionError || !accessToken) {
      console.warn(`[admin] teacher-create-session: ${sessionError?.name ?? "missing"}`);
      return { error: "Your admin session has expired. Sign in again and retry.", values };
    }
    const { data: result, error } = await supabase.functions.invoke<{ ok: boolean; code?: string }>(
      "admin-create-teacher-v2",
      {
        body: { fullName: fullName.value, email: email.value, university: university.value, password },
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (error || !result) {
      console.warn(`[admin] teacher-create-function: ${error?.name ?? "no-response"}`);
      return { error: TEACHER_BROKEN, values };
    }
    if (!result.ok) {
      if (result.code === "email_exists") return { fields: { email: "An account with this email already exists." }, values };
      if (result.code === "rate_limited") return { error: TOO_MANY, values };
      if (result.code === "workspace_not_ready") return { error: "Teacher workspace setup is not available yet. Complete the CMS database migration first.", values };
      if (result.code === "weak_password" || result.code === "invalid_request") return { fields: { password: "Choose a strong initial password that meets the password rules." }, values };
      if (result.code === "unauthorized" || result.code === "forbidden") return { error: "Not allowed.", values };
      if (result.code === "mfa_required") return { error: "Sign in again with your authenticator code, then retry.", values };
      return { error: TEACHER_BROKEN, values };
    }
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Created the teacher account for ${email.value}. Give the teacher this initial password through a separate secure channel; they must change it before using HeapHop.` };
  } catch (error) {
    console.warn(`[admin] create-teacher: ${(error as Error).name}`);
    return { error: TEACHER_BROKEN, values };
  }
}

async function targetAccount(target: unknown, requiredRole: "teacher" | "non-teacher") {
  if (!isUuid(target)) return null;
  const { data } = await (await serverSupabase()).from("profiles")
    .select("id, email, role").eq("id", target).maybeSingle();
  if (!data || (requiredRole === "teacher" ? data.role !== "teacher" : data.role === "teacher")) return null;
  return data;
}

async function removeAccount(_prev: FormState, form: FormData, requiredRole: "teacher" | "non-teacher"): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const target = form.get("userId");
  const confirmEmail = form.get("confirmEmail");
  if (viewer.role !== "admin" || !isUuid(target)) return { error: "Not allowed." };
  if (target === viewer.id) return { error: "You can't delete your own account." };
  if (typeof confirmEmail !== "string" || !confirmEmail.trim()) return { error: "Type the account's email to confirm." };
  const targetRow = await targetAccount(target, requiredRole);
  if (!targetRow) return { error: requiredRole === "teacher" ? "That teacher no longer exists." : "That user no longer exists or is listed under Teacher Accounts." };
  if (confirmEmail.trim().toLowerCase() !== targetRow.email.toLowerCase()) return { error: "The email you typed doesn't match this account." };
  let receiver: { id: string; email: string } | null = null;
  let deleteEverything = false;
  if (requiredRole === "teacher") {
    const receiverId = form.get("receiverId");
    if (form.get("deleteEverything") === "yes" && !receiverId) {
      // Allowed only when no other active teacher could receive the content: the Edge Function
      // checks that with the service role and answers receiver_required otherwise.
      deleteEverything = true;
    } else {
      if (!isUuid(receiverId) || receiverId === target) return { error: "Choose the teacher who will receive this teacher's classrooms, lessons and files." };
      const receiverRow = await targetAccount(receiverId, "teacher");
      if (!receiverRow) return { error: "The receiving teacher no longer exists. Choose another teacher." };
      receiver = { id: receiverRow.id, email: receiverRow.email };
    }
  }
  if (!(await allow("adminDelete", viewer.id))) return { error: TOO_MANY };
  const supabase = await serverSupabase();
  if (requiredRole === "teacher" && (receiver || deleteEverything)) {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionError || !accessToken) return { error: "Your admin session has expired. Sign in again and retry." };
    const { data: result, error } = await supabase.functions.invoke<{ ok: boolean; code?: string }>(
      "admin-delete-teacher",
      { body: receiver ? { targetId: target, confirmEmail: confirmEmail.trim(), receiverId: receiver.id } : { targetId: target, confirmEmail: confirmEmail.trim(), deleteEverything: true }, headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (error || !result) {
      console.warn(`[admin] teacher-delete-function: ${error?.name ?? "no-response"}`);
      return { error: "Couldn't safely delete that teacher account. It has been disabled if storage cleanup had started; retry after checking the account." };
    }
    if (!result.ok) {
      if (result.code === "rate_limited") return { error: TOO_MANY };
      if (result.code === "email_mismatch") return { error: "The email you typed doesn't match this account." };
      if (result.code === "teacher_not_found") return { error: "That teacher no longer exists." };
      if (result.code === "forbidden" || result.code === "unauthorized") return { error: "Not allowed." };
      if (result.code === "mfa_required") return { error: "Sign in again with your authenticator code, then retry." };
      if (result.code === "receiver_invalid") return { error: "The receiving teacher must be an active teacher account. Choose another teacher." };
      if (result.code === "receiver_required") return { error: "Another active teacher exists. Choose them to receive this teacher's classrooms, lessons and files." };
      if (result.code === "transfer_failed") {
        return { error: "The teacher has been disabled, but their content could not be fully transferred yet. Nothing was deleted. Retry Delete with the same receiving teacher." };
      }
      if (result.code === "storage_cleanup_failed" || result.code === "auth_delete_failed") {
        return { error: "The teacher has been disabled, but their account or files could not be fully removed. Retry Delete after reviewing the storage configuration." };
      }
      return { error: "Couldn't safely delete that teacher account." };
    }
  } else {
    const { error } = await supabase.rpc("admin_delete_user", { target });
    if (error) {
      if (error.code === "42501") return { error: "Not allowed." };
      if (error.code === "P0002") return { error: "That account no longer exists." };
      return { error: "Couldn't delete that account." };
    }
  }
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: receiver
      ? `Moved ${targetRow.email}'s classrooms, lessons and files to ${receiver.email}, then deleted the account.`
      : deleteEverything
        ? `Deleted ${targetRow.email} with all of their classrooms, lessons and files.`
        : `Deleted ${targetRow.email}.`,
  };
}

/** A teacher lost their authenticator. The admin confirms with a fresh code of their own first. */
export async function resetTeacherMfa(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const target = form.get("userId");
  const code = String(form.get("adminCode") ?? "").trim();
  if (viewer.role !== "admin" || !isUuid(target)) return { error: "Not allowed." };
  if (!isTotpCode(code)) return { error: "Enter the 6-digit code from your own authenticator app." };
  const teacher = await targetAccount(target, "teacher");
  if (!teacher) return { error: "That teacher no longer exists." };
  if (!(await allow("mfaUser", viewer.id))) return { error: TOO_MANY };
  const supabase = await serverSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (!factor) return { error: "Not allowed." };
  const { error: codeError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (codeError) return { error: "Your code didn't work. Codes change every 30 seconds." };
  const { error } = await supabase.rpc("admin_reset_teacher_mfa", { p_teacher: target });
  if (error) return { error: error.code === "42501" ? "Not allowed." : "Couldn't reset two-factor sign-in for that teacher." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Reset two-factor sign-in for ${teacher.email}. They are signed out and will set up a new authenticator at their next sign-in.` };
}

export async function deleteUser(_prev: FormState, form: FormData): Promise<FormState> {
  return removeAccount(_prev, form, "non-teacher");
}
export async function deleteTeacher(_prev: FormState, form: FormData): Promise<FormState> {
  return removeAccount(_prev, form, "teacher");
}

async function changeAccountDisabled(_prev: FormState, form: FormData, requiredRole: "teacher" | "non-teacher"): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const target = form.get("userId");
  const value = form.get("disable") === "true";
  if (viewer.role !== "admin" || !isUuid(target)) return { error: "Not allowed." };
  if (target === viewer.id) return { error: "You can't disable your own account." };
  if (!await targetAccount(target, requiredRole)) {
    return { error: requiredRole === "teacher" ? "That teacher no longer exists." : "That user no longer exists or is listed under Teacher Accounts." };
  }
  const { error } = await (await serverSupabase()).rpc("admin_set_disabled", { target, value });
  if (error) return { error: error.code === "42501" ? "Not allowed." : "Couldn't update that account." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: value ? "Account disabled." : "Account enabled." };
}
export async function setDisabled(_prev: FormState, form: FormData): Promise<FormState> {
  return changeAccountDisabled(_prev, form, "non-teacher");
}
export async function setTeacherDisabled(_prev: FormState, form: FormData): Promise<FormState> {
  return changeAccountDisabled(_prev, form, "teacher");
}

const spellingOf = (raw: FormDataEntryValue | null) => (typeof raw === "string" && raw.trim().length >= 1 && raw.length <= 120 ? raw : null);

export async function mergeUniversity(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const spelling = spellingOf(form.get("spelling"));
  const target = Number(form.get("target"));
  if (viewer.role !== "admin" || !spelling) return { error: "Not allowed." };
  if (!Number.isInteger(target) || target <= 0) return { error: "Pick a university from the list to merge into." };
  const { error } = await (await serverSupabase()).rpc("admin_merge_university", { spelling, target });
  if (error) return { error: error.code === "42501" ? "Not allowed." : "Couldn't merge that name." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Merged “${spelling}”. Future sign-ups with it are matched too.` };
}

export async function addUniversity(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const spelling = spellingOf(form.get("spelling"));
  const name = cleanUniversity(form.get("name"));
  if (viewer.role !== "admin" || !spelling) return { error: "Not allowed." };
  if (name.error) return { error: name.error };
  const { error } = await (await serverSupabase()).rpc("admin_add_university", { spelling, name: name.value });
  if (error) {
    if (error.code === "42501") return { error: "Not allowed." };
    if (error.code === "23505") return { error: `“${name.value}” is already in the list. Merge into it instead.` };
    return { error: "Couldn't add that university." };
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Added “${name.value}” to the list.` };
}
