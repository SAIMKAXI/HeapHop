// Runs on the server before every page. It:
//  1. gives the response a fresh nonce and a strict Content-Security-Policy;
//  2. refreshes the Supabase session, keeping it in httpOnly, Secure, SameSite cookies;
//  3. sends visitors without an account (or with a disabled one, or who still owe an MFA code)
//     away from Learn, the editor, the account page and the admin page.
// Pages and the database check again; this is the first gate, not the only one.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { twoFactorState } from "@/server/assurance";
import { contentSecurityPolicy, DISABLED_COOKIE, DISABLED_HEADER, isSafeSupabaseTarget, newNonce, SESSION_COOKIE } from "@/server/policy";
import { isReference, referenceFor } from "@/server/reference";
import { isProtected } from "@/server/validate";

// Set only by this proxy after it has verified the session. The root layout and protected
// server pages/actions can reuse the result instead of repeating the same Auth/profile calls.
const VIEWER_CONTEXT_HEADER = "x-hh-viewer-context";

/** The Supabase project's origin, for the upload rule in the CSP (empty if it isn't a valid URL). */
function storageOrigin(url: string | undefined): string {
  try { return url ? new URL(url).origin : ""; } catch { return ""; }
}

export async function proxy(request: NextRequest) {
  const nonce = newNonce();
  const https = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const csp = contentSecurityPolicy(nonce, {
    dev: process.env.NODE_ENV === "development",
    https,
    captcha: Boolean(process.env.HCAPTCHA_SITE_KEY),
    supabase: storageOrigin(process.env.SUPABASE_URL),
  });
  const forwarded = new Headers(request.headers);
  // Never trust a client-supplied copy of our internal, verified session context.
  forwarded.delete(VIEWER_CONTEXT_HEADER);
  forwarded.set("x-nonce", nonce);
  forwarded.set("content-security-policy", csp);
  const path = request.nextUrl.pathname;
  // Only this proxy may tell the login page an account was just disabled (see DISABLED_COOKIE).
  forwarded.delete(DISABLED_HEADER);
  const disabledNote = path === "/login" ? request.cookies.get(DISABLED_COOKIE)?.value : undefined;
  if (disabledNote !== undefined) forwarded.set(DISABLED_HEADER, isReference(disabledNote) ? disabledNote : "none");

  let response = NextResponse.next({ request: { headers: forwarded } });
  const setViewerContext = (context: string) => {
    forwarded.set(VIEWER_CONTEXT_HEADER, context);
    // Rebuild the forwarded request headers while retaining cookies and any headers written
    // by Supabase's cookie adapter (for example, headers associated with a token refresh).
    const previous = response;
    const next = NextResponse.next({ request: { headers: forwarded } });
    for (const cookie of previous.cookies.getAll()) next.cookies.set(cookie);
    previous.headers.forEach((value, name) => {
      const lower = name.toLowerCase();
      if (!lower.startsWith("x-middleware-") && lower !== "set-cookie") next.headers.set(name, value);
    });
    response = next;
  };
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const finish = (res: NextResponse) => {
    res.headers.set("content-security-policy", csp);
    if (disabledNote !== undefined) res.cookies.set(DISABLED_COOKIE, "", { ...SESSION_COOKIE, path: "/login", maxAge: 0 });
    if (isProtected(path) || path.startsWith("/login") || path.startsWith("/signup")) res.headers.set("cache-control", "private, no-store");
    return res;
  };
  // The route handler validates Origin and performs the actual sign-out itself. Refreshing
  // claims here first adds a redundant Auth request to every logout.
  if (path === "/auth/logout" && request.method === "POST") return finish(response);
  // Fail closed on the CMS Preview if only shared/production Supabase values are present.
  if (!isSafeSupabaseTarget(url)) return finish(isProtected(path) ? NextResponse.redirect(new URL("/login", request.url)) : response);
  if (!url || !key) return finish(isProtected(path) ? NextResponse.redirect(new URL("/login", request.url)) : response);

  const supabase = createServerClient(url, key, {
    // Account status and other authorization data must be read live on every request.
    // A cached profile response could let a newly disabled session keep using protected pages.
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
    cookieOptions: SESSION_COOKIE,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, extraHeaders) {
        for (const { name, value } of list) request.cookies.set(name, value);
        forwarded.set("cookie", request.cookies.toString());
        response = NextResponse.next({ request: { headers: forwarded } });
        for (const { name, value, options } of list) response.cookies.set(name, value, { ...options, ...SESSION_COOKIE });
        for (const [k, v] of Object.entries(extraHeaders ?? {})) response.headers.set(k, v);
      },
    },
  });
  // Nothing may run between creating the client and this call (it refreshes the session).
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;

  // The Auth server's current record of this user: its authenticators and app_metadata. The copy
  // in the session cookie is never used. app_metadata is server-managed; user_metadata is
  // deliberately never used for access control.
  const { data: authData, error: authError } = sub ? await supabase.auth.getUser() : { data: { user: null }, error: null };
  const authUser = authData.user?.id === sub ? authData.user : null;
  const appMetadata = (data?.claims?.app_metadata as Record<string, unknown> | undefined)?.must_change_password === true || !authUser
    ? data?.claims?.app_metadata as Record<string, unknown> | undefined
    : authUser.app_metadata as Record<string, unknown>;

  const redirectTo = (to: string) => {
    const res = NextResponse.redirect(new URL(to, request.url));
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    return finish(res);
  };
  const mustChangePassword = appMetadata?.must_change_password === true;
  if (sub && mustChangePassword && path !== "/change-password" && !path.startsWith("/login/mfa") && path !== "/auth/logout") {
    return redirectTo("/change-password");
  }
  const here = path + request.nextUrl.search;
  const isAdminPath = path === "/admin" || path.startsWith("/admin/");
  const isTeacherPath = path === "/teacher" || path.startsWith("/teacher/");
  // The admin page does not admit it exists to anyone who isn't an admin: they get a plain 404.
  const notFound = () => {
    const res = NextResponse.rewrite(new URL("/__not-found", request.url), { status: 404, request: { headers: forwarded } });
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    return finish(res);
  };

  // The root layout used to call getViewer() after this proxy had already read the same claims.
  // On protected routes, the proxy also read the profile and MFA state, then the layout and
  // page read them again. Resolve the viewer once here and pass a proxy-created context to the
  // render/action request. Public route handlers do not need a viewer context.
  if (isProtected(path) && !sub) {
    if (isAdminPath) {
      setViewerContext("anonymous");
      return notFound();
    }
    return redirectTo(`/login?next=${encodeURIComponent(here)}`);
  }
  if (sub && (path === "/login" || path === "/signup")) return redirectTo("/learn");

  const accept = request.headers.get("accept") ?? "";
  const isPageRequest = accept.includes("text/html") || accept.includes("text/x-component") || request.headers.get("rsc") === "1";
  const needsViewer = isProtected(path) || (
    (isPageRequest || request.headers.has("next-action")) &&
    !path.startsWith("/api/") && !path.startsWith("/auth/")
  );
  if (needsViewer && !isProtected(path)) {
    // Public pages still need the header session, but the layout can load its profile itself.
    // Passing the already verified subject avoids a second Auth claims lookup without moving
    // profile/MFA data fetching into Proxy for otherwise public pages.
    setViewerContext(sub ? `subject:${sub}` : "anonymous");
  }

  if (isProtected(path)) {
    const { data: sessionData } = await supabase.auth.getSession();
    const { hasMfa, mfaDone } = twoFactorState(authUser?.factors, data?.claims?.aal);

    // Re-read the authorization row directly for every protected request. Do not reuse
    // a profile value from a previous render or rely on a cached PostgREST response.
    // The user's verified access token and publishable key preserve normal RLS enforcement.
    type ProfileRecord = {
      email: string;
      full_name: string;
      university: string;
      role: string;
      disabled: boolean;
    };
    let profile: ProfileRecord | null = null;
    // "unknown" means the account status could not be read (a network or server hiccup). That
    // must not grant access, but it must not sign the visitor out everywhere either.
    let profileState: "found" | "missing" | "unknown" = "unknown";
    const accessToken = sessionData.session?.access_token;
    if (!authUser) {
      // Without that record, whether a code is still owed is unknown, so nothing opens. A refused
      // session is over; anything else is a hiccup.
      if (authError?.status === 401 || authError?.status === 403) profileState = "missing";
    } else if (accessToken) {
      try {
        const profileUrl = new URL("/rest/v1/profiles", url);
        profileUrl.searchParams.set("id", `eq.${sub}`);
        profileUrl.searchParams.set("select", "email,full_name,university,role,disabled");
        const profileResponse = await fetch(profileUrl, {
          method: "GET",
          headers: {
            apikey: key,
            authorization: `Bearer ${accessToken}`,
            accept: "application/json",
            "cache-control": "no-cache",
          },
          cache: "no-store",
        });
        if (profileResponse.ok) {
          const rows = await profileResponse.json() as ProfileRecord[];
          profile = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
          profileState = Array.isArray(rows) ? (profile ? "found" : "missing") : "unknown";
        } else if (profileResponse.status === 401 || profileResponse.status === 403) {
          // The database refused this session (revoked, expired or invalid): it is over, not a hiccup.
          profileState = "missing";
        }
      } catch {
        // A failed account-status read must never grant access to a protected route.
        profile = null;
        profileState = "unknown";
      }
    }
    if (profile && !profile.disabled) {
      setViewerContext(`viewer:${encodeURIComponent(JSON.stringify({
        id: sub,
        email: profile.email,
        fullName: profile.full_name,
        university: profile.university,
        role: profile.role,
        mustChangePassword,
        hasMfa,
        mfaDone,
      }))}`);
    } else {
      setViewerContext("anonymous");
    }
    if (profileState === "unknown") {
      // Show a "try again" page; keep the session so a reload works once the service is back.
      const res = NextResponse.rewrite(new URL("/unavailable", request.url), { status: 503, request: { headers: forwarded } });
      for (const c of response.cookies.getAll()) res.cookies.set(c);
      res.headers.set("retry-after", "5");
      return finish(res);
    }
    if (!profile || profile.disabled) {
      // The account was disabled or deleted: end every session it has.
      await supabase.auth.signOut();
      const email = data?.claims?.email;
      const ref = await referenceFor(typeof email === "string" ? email : null);
      const res = NextResponse.redirect(new URL("/login", request.url));
      for (const c of response.cookies.getAll()) res.cookies.set(c);
      res.cookies.set(DISABLED_COOKIE, ref ?? "none", { ...SESSION_COOKIE, path: "/login", maxAge: 300 });
      return finish(res);
    }
    if (!mfaDone) return redirectTo(`/login/mfa?next=${encodeURIComponent(here)}`);
    // Teachers and admins must set up two-factor sign-in before anything else. The database
    // also refuses their CMS and admin data without an aal2 session.
    const staff = profile.role === "teacher" || profile.role === "admin";
    if (staff && !hasMfa && path !== "/account" && path !== "/change-password") {
      return redirectTo("/account");
    }
    if (isAdminPath && profile.role !== "admin") return notFound();
    // The CMS is only for teacher accounts; admins manage accounts rather than authoring lessons.
    if (isTeacherPath && profile.role !== "teacher") return notFound();
  }
  return finish(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|media/|favicon.ico|icon.svg).*)"],
};
