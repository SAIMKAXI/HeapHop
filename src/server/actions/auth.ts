"use server";
// Sign-up, login, the MFA step and logout. These run only on the server. Next.js checks that
// every server action call comes from this site's own pages (Origin must match Host), and the
// session cookie is SameSite, so another site cannot submit these forms for a visitor (CSRF).
// Errors are logged by code only: never an email, a password or a token.
import { headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { referenceFor, reviewMailto } from "../reference";
import { allow, clientIp } from "../rate-limit";
import { bareSupabase, serverSupabase } from "../supabase";
import { cleanEmail, isEmailOtpCode, isTotpCode, passwordProblem, safeNext, validateSignup, type FieldErrors } from "../validate";
import { requireViewer } from "../session";

export interface FormState {
  ok?: boolean;
  message?: string;
  error?: string;
  fields?: FieldErrors;
  /** What the visitor typed (never the password), to put back in the form. */
  values?: Record<string, string>;
  /** Set when the account is disabled (shown only after the right password). */
  disabled?: { reference: string | null; reviewUrl: string };
}

const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const BROKEN = "Something went wrong on our side. Please try again.";
const CAPTCHA = "Please complete the “I am human” check and try again.";

/** The CAPTCHA token the browser widget put in the form (empty when CAPTCHA is off). */
function captchaToken(form: FormData): string | undefined {
  const t = form.get("captchaToken");
  return typeof t === "string" && t ? t : undefined;
}

function isCaptchaError(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && (error.code === "captcha_failed" || /captcha/i.test(error.message ?? "")));
}

async function siteOrigin(): Promise<string> {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

function logCode(where: string, error: { code?: string; status?: number } | null | undefined) {
  if (error) console.warn(`[auth] ${where}: ${error.code ?? "error"} (${error.status ?? "-"})`);
}

export async function signUp(_prev: FormState, form: FormData): Promise<FormState> {
  const { input, errors } = validateSignup(form);
  const values = { fullName: input.fullName, email: input.email, university: input.university };
  if (Object.keys(errors).length) return { fields: errors, values };
  try {
    if (!(await allow("signupIp", await clientIp()))) return { error: TOO_MANY, values };
    const supabase = await serverSupabase();
    const { error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.fullName, university: input.university },
        emailRedirectTo: `${await siteOrigin()}/auth/callback`,
        captchaToken: captchaToken(form),
      },
    });
    if (error) {
      logCode("signup", error);
      if (isCaptchaError(error)) return { error: CAPTCHA, values };
      if (error.code === "weak_password") return { fields: { password: "Choose a stronger password." }, values };
      if (error.code === "over_email_send_rate_limit" || error.status === 429) return { error: "We can't send more emails right now. Try again in an hour.", values };
      return { error: BROKEN, values };
    }
  } catch (e) {
    console.warn(`[auth] signup: ${(e as Error).name}`);
    return { error: BROKEN, values };
  }
  // The same answer whether or not the email already has an account, so nobody can use this form
  // to find out who has signed up.
  return { ok: true, message: `If ${input.email} can be used, we've sent a link to it. Open it to finish signing up.` };
}

const DISABLED = "Your account has been disabled.";

export async function logIn(_prev: FormState, form: FormData): Promise<FormState> {
  const email = cleanEmail(form.get("email"));
  const password = form.get("password");
  const next = safeNext(form.get("next"));
  const values = { email: email.value };
  if (email.error || typeof password !== "string" || !password) return { error: "Enter your email and password.", values };
  if (password.length > 200) return { error: "Email or password is wrong.", values };
  let mfa = false;
  try {
    if (!(await allow("loginIp", await clientIp())) || !(await allow("loginEmail", email.value))) return { error: TOO_MANY, values };
    const supabase = await serverSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.value, password, options: { captchaToken: captchaToken(form) } });
    if (error || !data.user) {
      logCode("login", error);
      if (isCaptchaError(error)) return { error: CAPTCHA, values };
      if (error?.code === "email_not_confirmed") return { error: "Confirm your email first: open the link we sent you.", values };
      // Accounts are not banned inside Supabase (see admin_set_disabled), so a "banned" answer
      // can't prove the password was right: say nothing more than for a wrong password.
      if (error?.status === 429) return { error: TOO_MANY, values };
      return { error: "Email or password is wrong.", values };
    }
    // The password was right. A disabled account is signed straight out and told why, with a way
    // to ask for a review; nobody without the password ever learns the account is disabled.
    const [{ data: profile }, { data: aal }] = await Promise.all([
      supabase.from("profiles").select("disabled").eq("id", data.user.id).maybeSingle(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    if (!profile || profile.disabled) {
      await supabase.auth.signOut();
      const reference = await referenceFor(data.user.email ?? email.value);
      return { error: DISABLED, values, disabled: { reference, reviewUrl: reviewMailto(reference) } };
    }
    mfa = aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2";
  } catch (e) {
    console.warn(`[auth] login: ${(e as Error).name}`);
    return { error: BROKEN, values };
  }
  // Replace the login page in history, so Back from the next page doesn't return to the form.
  redirect(mfa ? `/login/mfa?next=${encodeURIComponent(next)}` : next, RedirectType.replace);
}

export async function verifyMfa(_prev: FormState, form: FormData): Promise<FormState> {
  const code = String(form.get("code") ?? "").trim();
  const next = safeNext(form.get("next"));
  if (!isTotpCode(code)) return { fields: { code: "Enter the 6-digit code from your authenticator app." } };
  try {
    const supabase = await serverSupabase();
    const { data: claims } = await supabase.auth.getClaims();
    const sub = claims?.claims?.sub;
    if (!sub) redirect("/login");
    if (!(await allow("mfaUser", sub))) return { error: TOO_MANY };
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp.find((f) => f.status === "verified");
    if (!factor) redirect(next, RedirectType.replace);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) {
      logCode("mfa", error);
      return { fields: { code: "That code didn't work. Codes change every 30 seconds." } };
    }
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.warn(`[auth] mfa: ${(e as Error).name}`);
    return { error: BROKEN };
  }
  redirect(next, RedirectType.replace);
}

export async function logOut(): Promise<void> {
  try {
    const supabase = await serverSupabase();
    await supabase.auth.signOut();
  } catch {
    // Signing out of a session that is already gone is fine.
  }
  redirect("/");
}


/**
 * Request password recovery using an email OTP. The email's link only opens the code-entry page;
 * opening it cannot consume the one-time token or create a browser session.
 */
export async function requestReset(_prev: FormState, form: FormData): Promise<FormState> {
  const email = cleanEmail(form.get("email"));
  if (email.error) return { fields: { email: email.error }, values: { email: email.value } };
  const sent = { ok: true, message: `If ${email.value} has a HeapHop account, we've sent a six-digit password reset code. Enter it on the password page.` };
  try {
    if (!(await allow("resetIp", await clientIp())) || !(await allow("resetEmail", email.value))) return { error: TOO_MANY, values: { email: email.value } };
    const supabase = bareSupabase();
    const { error } = await supabase.auth.resetPasswordForEmail(email.value, {
      redirectTo: `${await siteOrigin()}/reset-password`,
      captchaToken: captchaToken(form),
    });
    if (error) {
      logCode("reset", error);
      if (isCaptchaError(error)) return { error: CAPTCHA, values: { email: email.value } };
      if (error.status === 429) return { error: "We can't send more emails right now. Try again in an hour.", values: { email: email.value } };
    }
  } catch (e) {
    console.warn(`[auth] reset: ${(e as Error).name}`);
    return { error: BROKEN, values: { email: email.value } };
  }
  return sent;
}

/**
 * Verify a password-recovery OTP and set the password in a throwaway Auth client.
 * The client never reads or writes the browser's cookies, so a visitor already signed in as an
 * administrator cannot accidentally turn this flow into that administrator's session.
 */
export async function setNewPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const email = cleanEmail(form.get("email"));
  const token = typeof form.get("token") === "string" ? String(form.get("token")).trim() : "";
  const password = form.get("password");
  const values = { email: email.value };
  const fields: NonNullable<FormState["fields"]> = {};
  if (email.error) fields.email = email.error;
  if (!isEmailOtpCode(token)) fields.code = "Enter the six-digit code from your email.";
  const problem = passwordProblem(password, email.value);
  if (problem) fields.password = problem;
  if (form.get("confirm") !== password) fields.confirm = "The two passwords don't match.";
  // Keep the unconsumed OTP when local password validation fails, so the user can correct
  // their password without having to request another email.
  if (Object.keys(fields).length) return { fields, values: { ...values, token } };
  try {
    if (!(await allow("resetCodeIp", await clientIp())) || !(await allow("resetCodeEmail", email.value))) return { error: TOO_MANY, values };
    const supabase = bareSupabase();
    const { data, error } = await supabase.auth.verifyOtp({ email: email.value, token, type: "recovery" });
    if (error || !data.user || data.user.email?.toLowerCase() !== email.value) {
      logCode("reset-otp", error);
      return { error: "That code is invalid or expired. Request a new code and try again.", values };
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("disabled").eq("id", data.user.id).maybeSingle();
    if (profileError || !profile || profile.disabled) {
      logCode("reset-profile", profileError);
      return { error: "This account cannot reset its password. Contact HeapHop support.", values };
    }
    const { error: updateError } = await supabase.auth.updateUser({ password: password as string });
    if (updateError) {
      logCode("new-password", updateError);
      if (updateError.code === "same_password") return { fields: { password: "Choose a password you haven't used here." }, values };
      return { error: BROKEN, values };
    }
    return { ok: true, message: "Your password has been updated. Sign in with your new password." };
  } catch (e) {
    console.warn(`[auth] new-password: ${(e as Error).name}`);
    return { error: BROKEN, values };
  }
}

/**
 * Accept an administrator-issued teacher invitation with a manually entered OTP.
 * A stateless client is deliberately used so this flow never adopts, replaces or signs out the
 * browser's existing student, teacher or administrator session.
 */
export async function acceptTeacherInvitation(_prev: FormState, form: FormData): Promise<FormState> {
  const email = cleanEmail(form.get("email"));
  const token = typeof form.get("token") === "string" ? String(form.get("token")).trim() : "";
  const password = form.get("password");
  const values = { email: email.value };
  const fields: NonNullable<FormState["fields"]> = {};
  if (email.error) fields.email = email.error;
  if (!isEmailOtpCode(token)) fields.code = "Enter the six-digit invitation code from your email.";
  const problem = passwordProblem(password, email.value);
  if (problem) fields.password = problem;
  if (form.get("confirm") !== password) fields.confirm = "The two passwords don't match.";
  // Password validation happens before OTP verification; preserve the still-unused code.
  if (Object.keys(fields).length) return { fields, values: { ...values, token } };

  try {
    if (!(await allow("teacherInviteCodeIp", await clientIp())) ||
        !(await allow("teacherInviteCodeEmail", email.value))) return { error: TOO_MANY, values };
    const supabase = bareSupabase();
    const { data, error } = await supabase.auth.verifyOtp({ email: email.value, token, type: "invite" });
    if (error || !data.user || data.user.email?.toLowerCase() !== email.value) {
      logCode("teacher-invite-otp", error);
      return { error: "That invitation code is invalid or expired. Ask the HeapHop administrator for a fresh invitation.", values };
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("role, disabled").eq("id", data.user.id).maybeSingle();
    if (profileError || !profile || profile.role !== "teacher" || profile.disabled) {
      logCode("teacher-invite-profile", profileError);
      return { error: "This invitation is not attached to an active teacher account.", values };
    }
    const { error: updateError } = await supabase.auth.updateUser({ password: password as string });
    if (updateError) {
      logCode("teacher-invite-password", updateError);
      if (updateError.code === "same_password") return { fields: { password: "Choose a password you haven't used here." }, values };
      return { error: BROKEN, values };
    }
    return {
      ok: true,
      message: "Your teacher account is ready. Your current browser session was not changed. Log in using your teacher email and the password you just created.",
    };
  } catch (e) {
    console.warn(`[auth] teacher-invite-accept: ${(e as Error).name}`);
    return { error: BROKEN, values };
  }
}
