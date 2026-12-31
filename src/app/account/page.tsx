import type { Metadata } from "next";
import { requireViewer } from "@/server/session";
import { adminStats } from "@/server/queries/admin";
import { navClassrooms } from "@/server/queries/classrooms";
import { twoFactorStatus } from "@/server/queries/account";
import { listUniversities } from "@/server/universities";
import { AccountForms } from "./account-forms";
import { AccountFrame, type AccountWorkspace } from "./account-frame";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const viewer = await requireViewer("/account");
  const staff = viewer.role === "teacher" || viewer.role === "admin";
  const [{ factorId, recoveryCodesLeft, countryCode }, universities] = await Promise.all([
    twoFactorStatus(viewer),
    listUniversities(),
  ]);
  const workspace: AccountWorkspace | null = !factorId ? null
    : viewer.role === "teacher" ? { kind: "teacher", classrooms: await navClassrooms() }
    : viewer.role === "admin" ? { kind: "admin", toReview: (await adminStats()).to_review.length }
    : null;
  return (
    <AccountFrame workspace={workspace}><AccountForms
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
    /></AccountFrame>
  );
}
