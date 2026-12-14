"use client";
import { useActionState, useState, useTransition } from "react";
import type { FormState } from "@/server/actions/auth";
import { changePassword, confirmMfa, createRecoveryCodes, removeMfa, startMfa, updateProfile, type MfaSetup, type RecoveryCodesState } from "@/server/actions/account";
import { AuthCard, Banner, Field, Submit } from "@/ui/auth/form-bits";
import { LIMITS } from "@/server/validate";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";

const h2 = "mt-8 border-t border-card-border pt-6 text-lg font-bold first:mt-0 first:border-0 first:pt-0";

export function AccountForms({ email, fullName, university, universities, admin, mfaFactorId, recoveryCodesLeft = null, mfaRequired = false, mfaPrompt = false, continueTo = null }: {
  email: string; fullName: string; university: string; universities: University[]; admin: boolean; mfaFactorId: string | null;
  /** How many unused recovery codes the admin has (null for everyone else). */
  recoveryCodesLeft?: number | null;
  /** Teachers and admins must keep two-factor sign-in on. */
  mfaRequired?: boolean;
  /** The visitor was sent here because their staff account has no two-factor sign-in yet. */
  mfaPrompt?: boolean;
  continueTo?: string | null;
}) {
  const [profile, saveProfile, savingProfile] = useActionState<FormState, FormData>(updateProfile, {});
  const [pw, savePw, savingPw] = useActionState<FormState, FormData>(changePassword, {});
  const [confirm, confirmCode, confirming] = useActionState<RecoveryCodesState, FormData>(confirmMfa, {});
  const [fresh, setFresh] = useState<RecoveryCodesState | null>(null);
  const [creating, create] = useTransition();
  const shownCodes = fresh?.codes ?? confirm.codes;
  const [removal, remove, removing] = useActionState<FormState, FormData>(removeMfa, {});
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [starting, start] = useTransition();
  const mfaOn = (mfaFactorId && !removal.ok) || confirm.ok;
  return (
    <AuthCard wide title="Your account" intro={<>Signed in as <span className="font-semibold text-foreground">{email}</span>{admin && " · admin"}</>}>
      {mfaPrompt && !mfaOn && (
        <div className="mb-6" data-mfa-required>
          <Banner kind="error">Your account must use two-factor authentication. Set it up in the Two-factor authentication section below to continue.</Banner>
        </div>
      )}
      <section data-account-profile>
        <h2 className={h2}>Profile</h2>
        <form action={saveProfile} noValidate className="mt-4">
          {profile.error && <Banner kind="error">{profile.error}</Banner>}
          {profile.ok && <Banner kind="ok">{profile.message}</Banner>}
          <Field label="Full name" name="fullName" maxLength={LIMITS.name[1]} defaultValue={profile.values?.fullName ?? fullName} error={profile.fields?.fullName} />
          <UniversityPicker key={profile.values?.university ?? university} universities={universities} label="University or college" name="university" maxLength={LIMITS.university[1]} defaultValue={profile.values?.university ?? university} error={profile.fields?.university} />
          <Submit pending={savingProfile}>Save profile</Submit>
        </form>
      </section>

      <section data-account-password>
        <h2 className={h2}>Password</h2>
        <form action={savePw} noValidate className="mt-4">
          {pw.error && <Banner kind="error">{pw.error}</Banner>}
          {pw.ok && <Banner kind="ok">{pw.message}</Banner>}
          <Field label="Current password" name="current" type="password" autoComplete="current-password" maxLength={200} error={pw.fields?.current} />
          <Field label="New password" name="password" type="password" autoComplete="new-password" maxLength={72} error={pw.fields?.password}
            hint="At least 10 characters, mixing three of: lowercase, uppercase, numbers, symbols." />
          <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" maxLength={72} error={pw.fields?.confirm} />
          <Submit pending={savingPw}>Change password</Submit>
        </form>
      </section>

      <section data-account-mfa>
        <h2 className={h2}>Two-factor authentication (MFA)</h2>
        {mfaOn ? (
          <div className="mt-4">
            <Banner kind="ok">{confirm.ok ? confirm.message : "MFA is on. You're asked for a code from your authenticator app when you log in."}</Banner>
            {confirm.ok && mfaRequired && continueTo && (
              <a href={continueTo} className="mt-1 inline-flex min-h-10 items-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90" data-mfa-continue>
                Continue to {continueTo === "/admin" ? "the admin dashboard" : "your teacher workspace"}
              </a>
            )}
            {mfaRequired && (
              <p className="mt-3 text-xs text-muted-foreground" data-mfa-locked>Two-factor authentication is required for your account, so it can&apos;t be turned off. If you lose your authenticator app, contact the HeapHop team.</p>
            )}
            {admin && (
              <div className="mt-5 rounded-xl border border-card-border p-4" data-recovery-codes>
                <h3 className="font-semibold">Recovery codes</h3>
                {shownCodes ? (
                  <>
                    <p className="mt-1 text-sm text-muted-foreground">Save these somewhere safe now, away from your phone. Each code works once, and they won&apos;t be shown again.</p>
                    {fresh?.message && <p className="mt-2 text-sm text-success">{fresh.message}</p>}
                    <ol className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm sm:grid-cols-5" data-recovery-code-list>
                      {shownCodes.map((code) => <li key={code}>{code}</li>)}
                    </ol>
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(shownCodes.join("\n"))}
                      className="mt-3 inline-flex min-h-9 items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent">Copy codes</button>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground" data-recovery-codes-left>
                    {recoveryCodesLeft ? `You have ${recoveryCodesLeft} unused recovery code${recoveryCodesLeft === 1 ? "" : "s"}. ` : "You have no recovery codes. "}
                    If you lose your authenticator, a recovery code lets you sign in and set up a new one.
                  </p>
                )}
                {fresh?.error && <div className="mt-2"><Banner kind="error">{fresh.error}</Banner></div>}
                <button type="button" disabled={creating} onClick={() => create(async () => setFresh(await createRecoveryCodes()))}
                  className="mt-3 inline-flex min-h-9 items-center rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:opacity-90 disabled:opacity-60" data-create-recovery-codes>
                  {creating ? "Please wait…" : shownCodes || recoveryCodesLeft ? "Replace with new codes" : "Create recovery codes"}
                </button>
              </div>
            )}
            {mfaFactorId && !mfaRequired && (
              <form action={remove}>
                {removal.error && <Banner kind="error">{removal.error}</Banner>}
                <input type="hidden" name="factorId" value={mfaFactorId} />
                <button type="submit" disabled={removing} className="rounded-full border-2 border-card-border px-4 py-2 text-sm font-semibold hover:border-danger hover:text-danger">
                  Turn MFA off
                </button>
              </form>
            )}
          </div>
        ) : setup?.factorId ? (
          <div className="mt-4">
            <p className="text-sm text-muted-foreground">Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…), then type the code it shows.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: SVG made by Supabase */}
            <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} className="my-4 rounded-lg bg-white p-2" data-mfa-qr />
            <p className="mb-4 text-xs text-muted-foreground">Can&apos;t scan? Enter this key: <code className="break-all font-mono text-foreground">{setup.secret}</code></p>
            <form action={confirmCode} noValidate>
              {confirm.error && <Banner kind="error">{confirm.error}</Banner>}
              <input type="hidden" name="factorId" value={setup.factorId} />
              <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={confirm.fields?.code} />
              <Submit pending={confirming}>Turn MFA on</Submit>
            </form>
          </div>
        ) : (
          <div className="mt-4">
            <p className="mb-3 text-sm text-muted-foreground">Add a second step to logging in: a code from an app on your phone. Someone who learns your password still can&apos;t get in.</p>
            {setup?.error && <Banner kind="error">{setup.error}</Banner>}
            <button type="button" disabled={starting} onClick={() => start(async () => setSetup(await startMfa()))}
              className="inline-flex min-h-10 items-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-60" data-mfa-start>
              {starting ? "Please wait…" : "Set up MFA"}
            </button>
          </div>
        )}
      </section>
    </AuthCard>
  );
}
