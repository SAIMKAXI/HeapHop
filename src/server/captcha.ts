// The hCaptcha token from a form, for the Supabase Auth calls that need one. Supabase checks it:
// with CAPTCHA on, every password sign-in, sign-up and reset email without a token is refused.
export const CAPTCHA = "Please complete the “I am human” check and try again.";

/** The CAPTCHA token the browser widget put in the form (empty when CAPTCHA is off). */
export function captchaToken(form: FormData): string | undefined {
  const t = form.get("captchaToken");
  return typeof t === "string" && t ? t : undefined;
}

export function isCaptchaError(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && (error.code === "captcha_failed" || /captcha/i.test(error.message ?? "")));
}
