"use server";
// Admin actions. The page hides these from non-admins, but the real check is in the database:
// admin_set_disabled(), admin_merge_university() and admin_add_university() refuse anyone
// who is not an admin, whatever request they send.
import { revalidatePath } from "next/cache";
import { requireViewer } from "../session";
import { serverSupabase } from "../supabase";
import { allow } from "../rate-limit";
import { cleanEmail, cleanName, cleanUniversity, isUuid } from "../validate";
import type { FormState } from "./auth";

const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const TEACHER_INVITE_BROKEN = "Couldn't create the teacher account. Please check the server configuration and try again.";

/** Admin: invite a teacher through a JWT-verified Supabase Edge Function. */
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

    const configuredSite = process.env.SITE_URL;
    if (!configuredSite) throw new Error("SITE_URL is not configured.");
    const site = new URL(configuredSite);
    if (site.protocol !== "https:" || site.origin !== "https://heaphop.vercel.app") {
      throw new Error("SITE_URL is not the approved production origin.");
    }
    const redirectTo = new URL("/auth/callback?next=%2Freset-password", site.origin).toString();

    const supabase = await serverSupabase();
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionError || !accessToken) {
      console.warn(`[admin] teacher-invite-session: ${sessionError?.name ?? "missing"}`);
      return { error: "Your admin session has expired. Sign in again and retry.", values };
    }

    const { data: result, error: invokeError } = await supabase.functions.invoke<{ ok: boolean; code?: string }>(
      "admin-create-teacher",
      {
        body: { fullName: fullName.value, email: email.value, university: university.value, redirectTo },
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    if (invokeError || !result) {
      console.warn(`[admin] teacher-invite-function: ${invokeError?.name ?? "no-response"}`);
      return { error: TEACHER_INVITE_BROKEN, values };
    }

    if (!result.ok) {
      if (result.code === "email_exists") {
        return { fields: { email: "An account with this email already exists." }, values };
      }
      if (result.code === "rate_limited") return { error: TOO_MANY, values };
      if (result.code === "email_send_rate_limit") {
        return { error: "The invitation email limit has been reached. Try again later.", values };
      }
      if (result.code === "workspace_not_ready") {
        return { error: "Teacher workspace setup is not available yet. Complete the CMS database migration first.", values };
      }
      if (result.code === "unauthorized" || result.code === "forbidden") return { error: "Not allowed.", values };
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
