"use server";
// The account page: change name and university, change password, set up or remove MFA.
// Each action re-reads the session on the server; the database's RLS and column grants decide
// again what may change (only your own name and university).
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { CAPTCHA, captchaToken, isCaptchaError } from "../captcha";
import { allow } from "../rate-limit";
import { requireViewer } from "../session";
import { bareSupabase, serverSupabase } from "../supabase";
import { cleanCountryCode, cleanName, cleanUniversity, isTotpCode, isUuid, passwordProblem } from "../validate";
import { isLeakedPassword, LEAKED_PASSWORD } from "../pwned";
import type { FormState } from "./auth";

const BROKEN = "Something went wrong on our side. Please try again.";

export async function updateProfile(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/account");
  const name = cleanName(form.get("fullName"));
  const country = cleanCountryCode(form.get("countryCode"));
  const uni = cleanUniversity(form.get("university"));
  const values = { fullName: name.value, countryCode: country.value, university: uni.value };
  if (name.error || country.error || uni.error) {
    return { fields: { fullName: name.error, countryCode: country.error, university: uni.error }, values };
  }
  const supabase = await serverSupabase();
  // The database resolves Pakistani catalogue names and keeps international names as typed.
  const { data, error } = await supabase.from("profiles")
    .update({ full_name: name.value, country_code: country.value, university: uni.value })
    .eq("id", viewer.id).select("university, country_code").single();
  if (error) return { error: BROKEN, values };
  const saved = typeof data?.university === "string" ? data.university : uni.value;
  const savedCountry = typeof data?.country_code === "string" ? data.country_code : country.value;
  revalidatePath("/account");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Profile updated.", values: { ...values, university: saved, countryCode: savedCountry } };
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/account");
  const current = form.get("current");
  const password = form.get("password");
  if (typeof current !== "string" || !current) return { fields: { current: "Enter your current password." } };
  const problem = passwordProblem(password, viewer.email);
  if (problem) return { fields: { password: problem } };
  if (form.get("confirm") !== password) return { fields: { confirm: "The two passwords don't match." } };
  if (current === password) return { fields: { password: "Choose a password you haven't used here." } };
  if (!(await allow("passwordUser", viewer.id))) return { error: "Too many attempts. Wait a few minutes and try again." };
  if (await isLeakedPassword(password as string)) return { fields: { password: LEAKED_PASSWORD } };

  // The Auth-side current_password guard is configurable and may be off for hosted projects.
  // Independently verify it so this form never relies on that dashboard toggle being enabled.
  const verifier = bareSupabase();
  const { data: verification, error: verificationError } = await verifier.auth.signInWithPassword({
    email: viewer.email,
    password: current,
    options: { captchaToken: captchaToken(form) },
  });
  if (isCaptchaError(verificationError)) return { error: CAPTCHA };
  if (verificationError || !verification.session) {
    return { fields: { current: "Your current password is wrong." } };
  }
  // This throwaway client has its own in-memory session; revoke it before changing the real one.
  const { error: verifierSignOutError } = await verifier.auth.signOut({ scope: "local" });
  if (verifierSignOutError) {
    console.warn("[account] password-verifier-cleanup: " + (verifierSignOutError.code ?? "error") + " (" + (verifierSignOutError.status ?? "-") + ")");
    return { error: BROKEN };
  }

  const supabase = await serverSupabase();
  const { error } = await supabase.auth.updateUser({
    password: password as string,
    current_password: current,
  });
  if (error) {
    if (error.code === "current_password_invalid" || error.code === "invalid_credentials") {
      return { fields: { current: "Your current password is wrong." } };
    }
    if (error.code === "same_password") return { fields: { password: "Choose a password you haven't used here." } };
    return { error: error.code === "insufficient_aal" ? "Enter an MFA code first (log out and in again)." : BROKEN };
  }

  let message = "Password changed. Other devices will need to sign in again when their current access tokens expire.";
  try {
    const { error: revokeError } = await supabase.auth.signOut({ scope: "others" });
    if (revokeError) {
      console.warn(`[account] other-session-revocation: ${revokeError.code ?? "error"} (${revokeError.status ?? "-"})`);
      message = "Password changed, but we couldn't revoke other devices. Please sign out of any other devices manually.";
    }
  } catch (e) {
    console.warn(`[account] other-session-revocation: ${(e as Error).name}`);
    message = "Password changed, but we couldn't revoke other devices. Please sign out of any other devices manually.";
  }
  return { ok: true, message };
}

export interface MfaSetup extends FormState {
  factorId?: string;
  qr?: string;
  secret?: string;
}

export async function startMfa(): Promise<MfaSetup> {
  await requireViewer("/account");
  const supabase = await serverSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  // Clear half-finished set-ups first, so a new QR code always works.
  for (const f of factors?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `HeapHop ${Date.now()}` });
  if (error || !data) return { error: BROKEN };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

// Ten one-time codes, ten characters each (no 0/O, 1/I/L), shown as XXXXX-XXXXX.
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newRecoveryCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < 10) {
    let code = "";
    for (let i = 0; i < 10; i++) code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
    codes.add(code);
  }
  return [...codes];
}
const showCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

export interface RecoveryCodesState extends FormState {
  codes?: string[];
}

/** The admin's recovery codes are replaced; the new ones are returned once and never stored in plain text. */
async function replaceRecoveryCodes(): Promise<RecoveryCodesState> {
  const codes = newRecoveryCodes();
  const { error } = await (await serverSupabase()).rpc("replace_mfa_recovery_codes", { p_codes: codes });
  if (error) return { error: error.code === "42501" ? "Enter your authenticator code again (log out and in), then retry." : BROKEN };
  return { ok: true, codes: codes.map(showCode) };
}

export async function createRecoveryCodes(): Promise<RecoveryCodesState> {
  const viewer = await requireViewer("/account");
  if (viewer.role !== "admin") return { error: BROKEN };
  if (!(await allow("mfaUser", viewer.id))) return { error: "Too many attempts. Wait a few minutes and try again." };
  const result = await replaceRecoveryCodes();
  revalidatePath("/account");
  return result.ok ? { ...result, message: "New recovery codes created. Your old codes no longer work." } : result;
}

export async function confirmMfa(_prev: RecoveryCodesState, form: FormData): Promise<RecoveryCodesState> {
  const viewer = await requireViewer("/account");
  const factorId = form.get("factorId");
  const code = String(form.get("code") ?? "").trim();
  if (!isUuid(factorId)) return { error: BROKEN };
  if (!isTotpCode(code)) return { fields: { code: "Enter the 6-digit code from your authenticator app." } };
  if (!(await allow("mfaUser", viewer.id))) return { error: "Too many attempts. Wait a few minutes and try again." };
  const supabase = await serverSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { fields: { code: "That code didn't work. Check your phone's clock and try the newest code." } };
  revalidatePath("/account");
  const done = { ok: true, message: "MFA is on. You'll be asked for a code each time you log in." };
  if (viewer.role !== "admin") return done;
  // The session is now two-factor, so the admin's first set of recovery codes can be made.
  const codes = await replaceRecoveryCodes();
  return codes.ok ? { ...done, codes: codes.codes } : { ...done, message: `${done.message} Create your recovery codes below.` };
}

export async function removeMfa(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/account");
  const factorId = form.get("factorId");
  if (viewer.role !== "student") {
    return { error: "Two-factor authentication is required for your account, so it can't be turned off." };
  }
  if (!isUuid(factorId) || !viewer.mfaDone) return { error: BROKEN };
  const supabase = await serverSupabase();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { error: BROKEN };
  revalidatePath("/account");
  return { ok: true, message: "MFA is off." };
}
