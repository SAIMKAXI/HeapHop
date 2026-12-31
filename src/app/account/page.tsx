import type { Metadata } from "next";
import { requireViewer } from "@/server/session";
import { twoFactorStatus } from "@/server/queries/account";
import { listUniversities } from "@/server/universities";
import { AccountForms } from "./account-forms";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const viewer = await requireViewer("/account");
  const staff = viewer.role === "teacher" || viewer.role === "admin";
  const [{ factorId, recoveryCodesLeft, countryCode }, universities] = await Promise.all([
    twoFactorStatus(viewer),
    listUniversities(),
  ]);
  return (
    <AccountForms
      email={viewer.email}
      fullName={viewer.fullName}
      countryCode={countryCode}
      university={viewer.university}
      universities={universities}
      admin={viewer.role === "admin"}
      mfaFactorId={factorId}
      recoveryCodesLeft={recoveryCodesLeft}
      mfaRequired={staff}
      mfaPrompt={staff && !factorId}
      captchaSiteKey={process.env.HCAPTCHA_SITE_KEY}
      continueTo={viewer.role === "admin" ? "/admin" : viewer.role === "teacher" ? "/teacher" : null}
    />
  );
}
