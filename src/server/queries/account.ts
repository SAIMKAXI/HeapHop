// What the Account page shows about authentication and the visitor's country.
import type { Viewer } from "../session";
import { serverSupabase } from "../supabase";

/** The visitor's verified authenticator, remaining admin recovery codes, and country. */
export async function twoFactorStatus(viewer: Viewer): Promise<{
  factorId: string | null;
  recoveryCodesLeft: number | null;
  countryCode: string | null;
}> {
  const supabase = await serverSupabase();
  const [{ data: factors }, { data: profile }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.from("profiles").select("country_code").eq("id", viewer.id).maybeSingle(),
  ]);
  const factor = factors?.totp.find((f) => f.status === "verified");
  const countryCode = typeof profile?.country_code === "string" ? profile.country_code : null;
  if (viewer.role !== "admin" || !factor) {
    return { factorId: factor?.id ?? null, recoveryCodesLeft: null, countryCode };
  }
  const { data } = await supabase.rpc("mfa_recovery_codes_left");
  return { factorId: factor.id, recoveryCodesLeft: typeof data === "number" ? data : 0, countryCode };
}
