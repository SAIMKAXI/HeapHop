// What the Account page shows about two-factor sign-in.
import type { Viewer } from "../session";
import { serverSupabase } from "../supabase";

/** The visitor's verified authenticator, and how many recovery codes an admin has left. */
export async function twoFactorStatus(viewer: Viewer): Promise<{ factorId: string | null; recoveryCodesLeft: number | null }> {
  const supabase = await serverSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (viewer.role !== "admin" || !factor) return { factorId: factor?.id ?? null, recoveryCodesLeft: null };
  const { data } = await supabase.rpc("mfa_recovery_codes_left");
  return { factorId: factor.id, recoveryCodesLeft: typeof data === "number" ? data : 0 };
}
