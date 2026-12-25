// Who is visiting, worked out on the server for each request. Pages and actions use this to
// decide what to show; the database's RLS policies decide again what data they may touch.
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { openedByEmailLink, twoFactorState } from "./assurance";
import { serverSupabase } from "./supabase";

const VIEWER_CONTEXT_HEADER = "x-hh-viewer-context";
export type AppRole = "student" | "teacher" | "admin";
export interface Viewer {
  id: string;
  email: string;
  fullName: string;
  university: string;
  role: AppRole;
  mfaDone: boolean;
  hasMfa: boolean;
  mustChangePassword: boolean;
}
type ProxyViewerContext =
  | { kind: "anonymous" }
  | { kind: "subject"; sub: string }
  | { kind: "viewer"; viewer: Viewer };

function viewerFromProxyContext(value: string | null): ProxyViewerContext | undefined {
  if (value === "anonymous") return { kind: "anonymous" };
  if (value?.startsWith("subject:")) {
    const sub = value.slice("subject:".length);
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sub)
      ? { kind: "subject", sub } : undefined;
  }
  if (value?.startsWith("viewer:")) {
    try {
      const viewer = JSON.parse(decodeURIComponent(value.slice("viewer:".length))) as Partial<Viewer>;
      if (typeof viewer.id === "string" && typeof viewer.email === "string" &&
        typeof viewer.fullName === "string" && typeof viewer.university === "string" &&
        (viewer.role === "student" || viewer.role === "teacher" || viewer.role === "admin") &&
        typeof viewer.mfaDone === "boolean" && typeof viewer.hasMfa === "boolean" &&
        typeof viewer.mustChangePassword === "boolean") {
        return { kind: "viewer", viewer: viewer as Viewer };
      }
    } catch { /* malformed context falls back to the normal server-side lookup */ }
  }
  return undefined;
}

export const getViewer = cache(async function getViewer(): Promise<Viewer | null> {
  let context: ProxyViewerContext | undefined;
  try { context = viewerFromProxyContext((await headers()).get(VIEWER_CONTEXT_HEADER)); } catch { /* non-render context */ }
  if (context?.kind === "anonymous") return null;
  if (context?.kind === "viewer") return context.viewer;

  let supabase;
  try { supabase = await serverSupabase(); } catch { return null; }
  const [{ data: claimsData }, { data: authData }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.auth.getUser(),
  ]);
  const sub = context?.kind === "subject" ? context.sub : claimsData?.claims?.sub;
  // Without the Auth server's own record of this user, whether they owe a code is unknown.
  if (!sub || claimsData?.claims?.sub !== sub || authData.user?.id !== sub) return null;
  const { data: profile } = await supabase.from("profiles").select("email, full_name, university, role, disabled").eq("id", sub).maybeSingle();
  if (!profile || profile.disabled) return null;
  return {
    id: sub, email: profile.email, fullName: profile.full_name, university: profile.university,
    role: profile.role, ...twoFactorState(authData.user.factors, claimsData.claims.aal),
    mustChangePassword: authData.user.app_metadata?.must_change_password === true,
  };
});

/** Teachers and admins must have a verified authenticator app (two-factor sign-in). */
export const staffNeedsMfa = (viewer: Pick<Viewer, "role" | "hasMfa">) =>
  (viewer.role === "teacher" || viewer.role === "admin") && !viewer.hasMfa;

/** Pages a staff account may still open before it has set up two-factor sign-in. */
export const MFA_SETUP_PATHS = ["/account", "/change-password"] as const;

export async function requireViewer(path: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!viewer.mfaDone) redirect(`/login/mfa?next=${encodeURIComponent(path)}`);
  if (viewer.mustChangePassword && path !== "/change-password") redirect("/change-password");
  if (staffNeedsMfa(viewer) && !MFA_SETUP_PATHS.some((p) => p === path)) redirect("/account");
  return viewer;
}

/** May this session choose a new password without the current one? Only soon after an emailed link. */
export async function mayResetPassword(): Promise<boolean> {
  const { data } = await (await serverSupabase()).auth.getClaims();
  return openedByEmailLink(data?.claims?.amr);
}
