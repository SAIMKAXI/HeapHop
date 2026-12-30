import type { Metadata } from "next";
import { requireViewer } from "@/server/session";
import { twoFactorStatus } from "@/server/queries/account";
import { listUniversities } from "@/server/universities";
import { serverSupabase } from "@/server/supabase";
import { AccountForms } from "./account-forms";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const viewer = await requireViewer("/account");
  const staff = viewer.role === "teacher" || viewer.role === "admin";
  const supabase = await serverSupabase();
  const [{ factorId, recoveryCodesLeft }, universities, profileResult] = await Promise.all([
    twoFactorStatus(viewer),
    listUniversities(),
    supabase.from("profiles").select("country_code").eq("id", viewer.id).maybeSingle(),
  ]);
  return (
    <AccountForms
      email={viewer.email}
      fullName={viewer.fullName}
      countryCode={profileResult.data?.country_code ?? null}
      university={viewer.university}
      universities={universities}
      admin={viewer.role === "admin"}
      mfaFactorId={factorId}
      recoveryCodesLeft={recoveryCodesLeft}
      mfaRequired={staff}
      mfaPrompt={staff && !factorId}
      continueTo={viewer.role === "admin" ? "/admin" : viewer.role === "teacher" ? "/teacher" : null}
    />
  );
}
