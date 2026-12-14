// Security settings shared by the proxy and the server: the Content-Security-Policy and how
// session cookies are written. Pure, so the tests check exactly what is sent.

/** Session cookies: never readable by page scripts, only sent over HTTPS, not sent by other sites' forms. */
export const SESSION_COOKIE = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

/** Where /auth/callback sends the visitor after a password-reset link (set only by requestReset). */
export const AFTER_AUTH_COOKIE = "hh_after_auth";

const TEACHER_CMS_BRANCH = "feat/teacher-cms-modules-1-8";
const PRODUCTION_SUPABASE_PROJECT = "wjzixjsdgefadwbcntsr";

/** The CMS Preview must never inherit shared credentials pointing at production. */
export function isSafeSupabaseTarget(url: string | undefined): boolean {
  if (process.env.VERCEL_ENV !== "preview") return true;

  // Missing Vercel system variables must not silently disable the guard. If the Git ref
  // cannot be identified, fail closed rather than inheriting shared preview credentials.
  const gitRef = process.env.VERCEL_GIT_COMMIT_REF;
  if (!gitRef) return false;
  if (gitRef !== TEACHER_CMS_BRANCH) return true;

  const testProjectRef = process.env.TEACHER_CMS_TEST_SUPABASE_PROJECT_ID ?? "";
  if (!/^[a-z0-9]{20}$/.test(testProjectRef) || testProjectRef === PRODUCTION_SUPABASE_PROJECT) return false;

  try {
    const target = new URL(url ?? "");
    return target.protocol === "https:" && target.hostname === `${testProjectRef}.supabase.co`;
  } catch {
    return false;
  }
}

/**
 * The policy for one response. Scripts run only from this site, and an inline script only with
 * this response's nonce ('strict-dynamic' lets those scripts load their own chunks). The browser
 * talks to Supabase only to upload teacher files through one-time links and to show a teacher's PDF
 * through a short-lived signed link; all auth requests go through our server.
 */
export function contentSecurityPolicy(nonce: string, { dev = false, https = true, captcha = false, supabase = "" } = {}): string {
  // Teacher uploads go from the browser straight to Storage through one-time links, so the browser
  // may call exactly that Storage path (and nothing else on Supabase).
  const hc = "https://hcaptcha.com https://*.hcaptcha.com";
  const base = supabase.replace(/\/$/, "");
  const storage = supabase ? ` ${base}/storage/v1/object/upload/sign/teacher-materials/` : "";
  // PDFs open in a frame straight from Storage through short-lived signed links.
  const frames = supabase ? `frame-src 'self' ${base}/storage/v1/object/sign/teacher-materials/${captcha ? ` ${hc}` : ""}` : captcha ? `frame-src ${hc}` : "";
  // hCaptcha (only when CAPTCHA protection is on): the widget runs in an iframe and talks to
  // hCaptcha; its script is loaded by our own bundle, so 'strict-dynamic' already covers it.
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React writes style="" attributes; styles cannot run code.
    `style-src 'self' 'unsafe-inline'${captcha ? ` ${hc}` : ""}`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${storage}${dev ? " ws:" : ""}${captcha ? ` ${hc}` : ""}`,
    "media-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(frames ? [frames] : []),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function newNonce(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/**
 * "This account was just disabled": the proxy sets this short-lived cookie when it signs a
 * disabled account out, and on the next /login request turns it into DISABLED_HEADER for the
 * page (deleting the cookie). Visitors can't send the header themselves (the proxy strips it),
 * so a link can't make the login page claim an account is disabled.
 */
export const DISABLED_COOKIE = "hh_disabled";
export const DISABLED_HEADER = "x-hh-disabled";
