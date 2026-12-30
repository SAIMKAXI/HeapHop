"use server";
import { withNotice } from "@/server/notice";
// Sign-up, login, the MFA step and password changes (logout is src/app/auth/logout). These run only on the server. Next.js checks that
// every server action call comes from this site's own pages (Origin must match Host), and the
// session cookie is SameSite, so another site cannot submit these forms for a visitor (CSRF).
// Errors are logged by code only: never an email, a password or a token.
import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { referenceFor, reviewMailto } from "../reference";
import { allow, clientIp } from "../rate-limit";
import { serverSupabase } from "../supabase";
import { isLeakedPassword, LEAKED_PASSWORD } from "../pwned";
import { cleanEmail, homeFor, isTotpCode, passwordProblem, safeNext, validateSignup, type FieldErrors } from "../validate";
import { AFTER_AUTH_COOKIE, SESSION_COOKIE } from "../policy";
import { mayResetPassword, requireViewer } from "../session";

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
  const values = { fullName: input.fullName, email: input.email, countryCode: input.countryCode, university: input.university };
  if (Object.keys(errors).length) return { fields: errors, values };
  try {
    if (!(await allow("signupIp", await clientIp())) || !(await allow("signupEmail", input.email))) return { error: TOO_MANY, values };
    if (await isLeakedPassword(input.password)) return { fields: { password: LEAKED_PASSWORD }, values };
    const supabase = await serverSupabase();
    const { error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.fullName, country_code: input.countryCode, university: input.university },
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
  let next = safeNext(form.get("next"), "");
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
      supabase.from("profiles").select("disabled, role").eq("id", data.user.id).maybeSingle(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    if (!profile || profile.disabled) {
      await supabase.auth.signOut();
      const reference = await referenceFor(data.user.email ?? email.value);
      return { error: DISABLED, values, disabled: { reference, reviewUrl: reviewMailto(reference) } };
    }
    mfa = aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2";
    if (data.user.app_metadata?.must_change_password === true) {
      next = "/change-password";
    } else if ((profile.role === "teacher" || profile.role === "admin") && aal?.nextLevel !== "aal2") {
      // Staff accounts must set up two-factor sign-in before anything else (see proxy.ts).
      next = "/account";
    }
    next ||= homeFor(profile.role);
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

/** Lost authenticator: a one-time recovery code (only the admin account has them). */
export async function redeemRecoveryCode(_prev: FormState, form: FormData): Promise<FormState> {
  const code = String(form.get("recoveryCode") ?? "").replace(/[^A-Za-z0-9]/g, "");
  const failed = { fields: { recoveryCode: "That recovery code didn't work. If you can't use your authenticator, contact the HeapHop team." } };
  if (code.length !== 10) return failed;
  try {
    const supabase = await serverSupabase();
    const { data: claims } = await supabase.auth.getClaims();
    const sub = claims?.claims?.sub;
    if (!sub) redirect("/login");
    if (!(await allow("mfaUser", sub))) return { error: TOO_MANY };
    const { data, error } = await supabase.rpc("use_mfa_recovery_code", { p_code: code });
    if (error) {
      logCode("recovery-code", error as { code?: string });
      return error.code === "54000" ? { error: TOO_MANY } : failed;
    }
    if (data !== true) return failed;
    // The stored session still lists the removed authenticator; fetch a fresh one.
    await supabase.auth.refreshSession();
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.warn(`[auth] recovery-code: ${(e as Error).name}`);
    return { error: BROKEN };
  }
  // The old authenticator is gone; the account page makes them add a new one before anything else.
  redirect("/account", RedirectType.replace);
}

export async function requestReset(_prev: FormState, form: FormData): Promise<FormState> {
  const email = cleanEmail(form.get("email"));
  if (email.error) return { fields: { email: email.error }, values: { email: email.value } };
  const sent = { ok: true, message: `If ${email.value} has a HeapHop account, we've sent it a link to choose a new password. Open it on this device.` };
  try {
    if (!(await allow("resetIp", await clientIp())) || !(await allow("resetEmail", email.value))) return { error: TOO_MANY, values: { email: email.value } };
    (await cookies()).set(AFTER_AUTH_COOKIE, "/reset-password", { ...SESSION_COOKIE, maxAge: 60 * 30 });
    const supabase = await serverSupabase();
    const { error } = await supabase.auth.resetPasswordForEmail(email.value, { redirectTo: `${await siteOrigin()}/auth/callback`, captchaToken: captchaToken(form) });
    if (error) {
      logCode("reset", error);
      // A failed CAPTCHA is the sender's own problem to fix, so unlike a missing account it is
      // surfaced rather than hidden behind the uniform success message.
      if (isCaptchaError(error)) return { error: CAPTCHA, values: { email: email.value } };
      if (error.status === 429) return { error: "We can't send more emails right now. Try again in an hour.", values: { email: email.value } };
    }
  } catch (e) {
    console.warn(`[auth] reset: ${(e as Error).name}`);
    return { error: BROKEN, values: { email: email.value } };
  }
  // The same answer whether or not the email has an account.
  return sent;
}

export async function setNewPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/reset-password");
  if (!(await mayResetPassword())) return { error: "This reset link has expired. Ask for a new one from the “Forgot password” page." };
  const password = form.get("password");
  const problem = passwordProblem(password, viewer.email);
  if (problem) return { fields: { password: problem } };
  if (form.get("confirm") !== password) return { fields: { confirm: "The two passwords don't match." } };
  if (!(await allow("passwordUser", viewer.id))) return { error: TOO_MANY };
  if (await isLeakedPassword(password as string)) return { fields: { password: LEAKED_PASSWORD } };
  const supabase = await serverSupabase();
  const { error } = await supabase.auth.updateUser({ password: password as string });
  if (error) {
    logCode("new-password", error);
    if (error.code === "same_password") return { fields: { password: "Choose a password you haven't used here." } };
    return { error: BROKEN };
  }

  let message = "Your password has been changed. Other devices will need to sign in again when their current access tokens expire.";
  try {
    const { error: revokeError } = await supabase.auth.signOut({ scope: "others" });
    if (revokeError) {
      logCode("new-password-session-revocation", revokeError);
      message = "Your password has been changed, but we couldn't revoke other devices. Please sign out of any other devices manually.";
    }
  } catch (e) {
    console.warn(`[auth] new-password-session-revocation: ${(e as Error).name}`);
    message = "Your password has been changed, but we couldn't sign out other devices. Please sign out of any other devices manually.";
  }
  return { ok: true, message };
}


/** Teacher first-login password rotation. Password and trusted marker change together in Auth. */
export async function changeTeacherPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/change-password");
  if (viewer.role !== "teacher" || !viewer.mustChangePassword) redirect("/teacher");
  const password = form.get("password");
  const problem = passwordProblem(password, viewer.email);
  if (problem) return { fields: { password: problem } };
  if (form.get("confirm") !== password) return { fields: { confirm: "The two passwords don't match." } };
  if (!(await allow("teacherPasswordChange", viewer.id))) return { error: TOO_MANY };
  if (await isLeakedPassword(password as string)) return { fields: { password: LEAKED_PASSWORD } };

  const supabase = await serverSupabase();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken) return { error: "Your session has expired. Log in again with the initial password." };
  const { data: result, error } = await supabase.functions.invoke<{ ok: boolean; code?: string }>(
    "teacher-password-change",
    { body: { password }, headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (error || !result) {
    console.warn(`[auth] teacher-password-change: ${error?.name ?? "no-response"}`);
    return { error: BROKEN };
  }
  if (!result.ok) {
    if (result.code === "rate_limited") return { error: TOO_MANY };
    if (result.code === "same_password") return { fields: { password: "Choose a password different from the initial password." } };
    if (result.code === "invalid_password") return { fields: { password: "Choose a stronger password." } };
    if (result.code === "not_required") {
      await supabase.auth.signOut({ scope: "local" });
      redirect(withNotice("/login", "passwordChanged"), RedirectType.replace);
    }
    return { error: BROKEN };
  }

  // The current JWT still carries the old app_metadata claim. Remove this local session and
  // require a fresh password login so the next JWT reflects must_change_password=false.
  await supabase.auth.signOut({ scope: "local" });
  redirect(withNotice("/login", "passwordChanged"), RedirectType.replace);
}
