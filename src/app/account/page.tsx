import type { Metadata } from "next";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { listUniversities } from "@/server/universities";
import { AccountForms } from "./account-forms";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer("/account");
  const staff = viewer.role === "teacher" || viewer.role === "admin";
  const [{ data: factors }, universities] = await Promise.all([(await serverSupabase()).auth.mfa.listFactors(), listUniversities()]);
  const factor = factors?.totp.find((f) => f.status === "verified");
  let recoveryCodesLeft: number | null = null;
  if (viewer.role === "admin" && factor) {
    const { data } = await (await serverSupabase()).rpc("mfa_recovery_codes_left");
    recoveryCodesLeft = typeof data === "number" ? data : 0;
  }
  return (
    <AccountForms
      email={viewer.email}
      fullName={viewer.fullName}
      university={viewer.university}
      universities={universities}
      admin={viewer.role === "admin"}
      mfaFactorId={factor?.id ?? null}
      recoveryCodesLeft={recoveryCodesLeft}
      mfaRequired={staff}
      mfaPrompt={staff && !factor && (await searchParams).mfa === "required"}
      continueTo={viewer.role === "admin" ? "/admin" : viewer.role === "teacher" ? "/teacher" : null}
    />
  );
}
