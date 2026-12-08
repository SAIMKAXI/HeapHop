"use server";
// Admin actions. The page hides these from non-admins, but the real check is in the database:
// admin_set_disabled(), admin_merge_university() and admin_add_university() refuse anyone
// who is not an admin, whatever request they send.
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireViewer } from "../session";
import { serverSupabase } from "../supabase";
import { adminSupabase } from "../supabase-admin";
import { allow } from "../rate-limit";
import { cleanEmail, cleanName, cleanUniversity, isUuid } from "../validate";
import type { FormState } from "./auth";

const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const TEACHER_INVITE_BROKEN = "Couldn't create the teacher account. Please check the server configuration and try again.";

async function teacherInviteRedirectTo(): Promise<string> {
  const configured = process.env.SITE_URL;
  if (configured) {
    const site = new URL(configured);
    if (site.protocol !== "https:" && !(site.protocol === "http:" && site.hostname === "localhost")) {
      throw new Error("SITE_URL must use HTTPS.");
    }
    return new URL("/auth/callback?next=%2Freset-password", site.origin).toString();
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("SITE_URL must be configured before sending teacher invitations.");
  }

  const requestHeaders = await headers();
  const host = (requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "")
    .split(",")[0].trim();
  const protocol = (requestHeaders.get("x-forwarded-proto") ?? "http").split(",")[0].trim().toLowerCase();
  if (!host || host.includes("/") || host.includes("\\") || /\s/.test(host) ||
      (protocol !== "https" && !(protocol === "http" && (host.startsWith("localhost") || host.startsWith("127.0.0.1"))))) {
    throw new Error("Cannot determine a safe invitation redirect URL.");
  }
  return new URL("/auth/callback?next=%2Freset-password", `${protocol}://${host}`).toString();
}

/** Admin: invite a teacher, promote the profile, and verify its private workspace. */
export async function createTeacher(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") return { error: "Not allowed." };

  const fullName = cleanName(form.get("fullName"));
  const email = cleanEmail(form.get("email"));
  const university = cleanUniversity(form.get("university"));
  const fields: NonNullable<FormState["fields"]> = {};
  if (fullName.error) fields.fullName = fullName.error;
  if (email.error) fields.email = email.error;
  if (university.error) fields.university = university.error;
  const values = { fullName: fullName.value, email: email.value, university: university.value };
  if (Object.keys(fields).length) return { fields, values };

  try {
    if (!(await allow("adminCreateTeacher", viewer.id))) return { error: TOO_MANY, values };

    const admin = adminSupabase();

    // Fail before sending an invitation if Module 1's workspace migration is not deployed.
    const { error: workspaceTableError } = await admin
      .from("teacher_workspaces")
      .select("id")
      .limit(1);
    if (workspaceTableError) {
      console.warn(`[admin] teacher-workspace-preflight: ${workspaceTableError.code ?? "error"}`);
      return { error: "Teacher workspace setup is not available yet. Complete the CMS database migration first.", values };
    }

    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id")
      .eq("email", email.value)
      .maybeSingle();
    if (lookupError) {
      console.warn(`[admin] teacher-email-lookup: ${lookupError.code ?? "error"}`);
      return { error: TEACHER_INVITE_BROKEN, values };
    }
    if (existing) return { fields: { email: "An account with this email already exists." }, values };

    const { data, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email.value, {
      data: { full_name: fullName.value, university: university.value },
      redirectTo: await teacherInviteRedirectTo(),
    });
    if (inviteError || !data.user) {
      if (inviteError) console.warn(`[admin] teacher-invite: ${inviteError.code ?? "error"} (${inviteError.status ?? "-"})`);
      if (inviteError?.status === 429 || inviteError?.code === "over_email_send_rate_limit") {
        return { error: "The invitation email limit has been reached. Try again later.", values };
      }
      if (inviteError?.code === "user_already_exists" || inviteError?.status === 422) {
        return { fields: { email: "An account with this email already exists." }, values };
      }
      return { error: TEACHER_INVITE_BROKEN, values };
    }

    const teacherId = data.user.id;
    const { data: promoted, error: promoteError } = await admin
      .from("profiles")
      .update({ role: "teacher" })
      .eq("id", teacherId)
      .select("id")
      .maybeSingle();

    if (promoteError || !promoted) {
      if (promoteError) console.warn(`[admin] teacher-promotion: ${promoteError.code ?? "error"}`);
      const { error: cleanupError } = await admin.auth.admin.deleteUser(teacherId);
      if (cleanupError) console.warn(`[admin] teacher-invite-cleanup: ${cleanupError.code ?? "error"}`);
      return { error: TEACHER_INVITE_BROKEN, values };
    }

    // Module 1's profile trigger must have provisioned the workspace on promotion.
    const { data: workspace, error: workspaceError } = await admin
      .from("teacher_workspaces")
      .select("id")
      .eq("teacher_id", teacherId)
      .maybeSingle();

    if (workspaceError || !workspace) {
      if (workspaceError) console.warn(`[admin] teacher-workspace-check: ${workspaceError.code ?? "error"}`);
      const { error: cleanupError } = await admin.auth.admin.deleteUser(teacherId);
      if (cleanupError) console.warn(`[admin] teacher-invite-cleanup: ${cleanupError.code ?? "error"}`);
      return { error: TEACHER_INVITE_BROKEN, values };
    }

    revalidatePath("/admin");
    return { ok: true, message: `Invitation sent to ${email.value}. The teacher can set a password from the email link.` };
  } catch (error) {
    console.warn(`[admin] create-teacher: ${(error as Error).name}`);
    return { error: TEACHER_INVITE_BROKEN, values };
  }
}


/**
 * Admin: permanently delete another account. Only a signed-in admin (checked again in the
 * database), never your own account, and the admin retypes the account's email to confirm, so a
 * click on the wrong row deletes nothing. Deletes are rate-limited per admin.
 */
export async function deleteUser(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const target = form.get("userId");
  const confirmEmail = form.get("confirmEmail");
  if (viewer.role !== "admin" || !isUuid(target)) return { error: "Not allowed." };
  if (target === viewer.id) return { error: "You can't delete your own account." };
  if (typeof confirmEmail !== "string" || !confirmEmail.trim()) return { error: "Type the account's email to confirm." };

  const supabase = await serverSupabase();
  // Match the typed email against the real account (admins may read all profiles).
  const { data: targetRow } = await supabase.from("profiles").select("email").eq("id", target).maybeSingle();
  if (!targetRow) return { error: "That account no longer exists." };
  if (confirmEmail.trim().toLowerCase() !== targetRow.email.toLowerCase()) return { error: "The email you typed doesn't match this account." };
  if (!(await allow("adminDelete", viewer.id))) return { error: TOO_MANY };

  const { error } = await supabase.rpc("admin_delete_user", { target });
  if (error) {
    if (error.code === "42501") return { error: "Not allowed." };
    if (error.code === "P0002") return { error: "That account no longer exists." };
    return { error: "Couldn't delete that account." };
  }
  revalidatePath("/admin");
  return { ok: true, message: `Deleted ${targetRow.email}.` };
}

export async function setDisabled(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const target = form.get("userId");
  const value = form.get("disable") === "true";
  if (viewer.role !== "admin" || !isUuid(target)) return { error: "Not allowed." };
  if (target === viewer.id) return { error: "You can't disable your own account." };
  const supabase = await serverSupabase();
  const { error } = await supabase.rpc("admin_set_disabled", { target, value });
  if (error) return { error: error.code === "42501" ? "Not allowed." : "Couldn't update that account." };
  revalidatePath("/admin");
  return { ok: true, message: value ? "Account disabled." : "Account enabled." };
}

const spellingOf = (raw: FormDataEntryValue | null) => (typeof raw === "string" && raw.trim().length >= 1 && raw.length <= 120 ? raw : null);

/** Admin: students' spelling `spelling` means the listed university `target`, now and from now on. */
export async function mergeUniversity(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/admin");
  const spelling = spellingOf(form.get("spelling"));
  const target = Number(form.get("target"));
  if (viewer.role !== "admin" || !spelling) return { error: "Not allowed." };
  if (!Number.isInteger(target) || target <= 0) return { error: "Pick a university from the list to merge into." };
  const { error } = await (await serverSupabase()).rpc("admin_merge_university", { spelling, target });
  if (error) return { error: error.code === "42501" ? "Not allowed." : "Couldn't merge that name." };
  revalidatePath("/admin");
  return { ok: true, message: `Merged “${spelling}”. Future sign-ups with it are matched too.` };
}

/** Admin: add a university to the list and match the spelling students used to it. */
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
  revalidatePath("/admin");
  return { ok: true, message: `Added “${name.value}” to the list.` };
}
