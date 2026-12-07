// Who is visiting, worked out on the server for each request. Pages and actions use this to
// decide what to show; the database's RLS policies decide again what data they may touch.
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { serverSupabase } from "./supabase";

const VIEWER_CONTEXT_HEADER = "x-hh-viewer-context";

export type AppRole = "student" | "teacher" | "admin";

export interface Viewer {
  id: string;
  email: string;
  fullName: string;
  university: string;
  role: AppRole;
  /** True once the visitor has passed MFA in this session (or has no MFA set up). */
  mfaDone: boolean;
  hasMfa: boolean;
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
      ? { kind: "subject", sub }
      : undefined;
  }
  if (value?.startsWith("viewer:")) {
    try {
      const viewer = JSON.parse(decodeURIComponent(value.slice("viewer:".length))) as Partial<Viewer>;
      if (
        typeof viewer.id === "string" &&
        typeof viewer.email === "string" &&
        typeof viewer.fullName === "string" &&
        typeof viewer.university === "string" &&
        (viewer.role === "student" || viewer.role === "teacher" || viewer.role === "admin") &&
        typeof viewer.mfaDone === "boolean" &&
        typeof viewer.hasMfa === "boolean"
      ) return { kind: "viewer", viewer: viewer as Viewer };
    } catch {
      // A malformed proxy context falls back to the normal server-side lookup.
    }
  }
  return undefined;
}

// React request caching also lets the root layout and a nested server page share one result.
export const getViewer = cache(async function getViewer(): Promise<Viewer | null> {
  let context: ProxyViewerContext | undefined;
  try {
    context = viewerFromProxyContext((await headers()).get(VIEWER_CONTEXT_HEADER));
  } catch {
    // Some non-render contexts have no proxy request headers; use the server client below.
  }
  if (context?.kind === "anonymous") return null;
  if (context?.kind === "viewer") return context.viewer;

  let supabase;
  try {
    supabase = await serverSupabase();
  } catch {
    return null; // not configured (e.g. the VS Code build): nobody is signed in
  }
  const sub = context?.kind === "subject"
    ? context.sub
    : (await supabase.auth.getClaims()).data?.claims?.sub;
  if (!sub) return null;
  const [{ data: profile }, { data: aal }] = await Promise.all([
    supabase.from("profiles").select("email, full_name, university, role, disabled").eq("id", sub).maybeSingle(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  if (!profile || profile.disabled) return null;
  return {
    id: sub,
    email: profile.email,
    fullName: profile.full_name,
    university: profile.university,
    role: profile.role,
    hasMfa: aal?.nextLevel === "aal2",
    mfaDone: aal?.nextLevel !== "aal2" || aal?.currentLevel === "aal2",
  };
});

/** For pages that need an account: the viewer, or a redirect to log in. */
export async function requireViewer(path: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!viewer.mfaDone) redirect(`/login/mfa?next=${encodeURIComponent(path)}`);
  return viewer;
}
