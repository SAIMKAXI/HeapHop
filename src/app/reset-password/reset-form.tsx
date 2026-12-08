"use client";
import { useActionState } from "react";
import Link from "next/link";
import { setNewPassword, type FormState } from "@/server/actions/auth";
import { AuthCard, Banner, Field, Submit } from "@/ui/auth/form-bits";
import { PasswordField } from "@/ui/auth/password-field";

export function ResetForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(setNewPassword, {});
  return (
    <AuthCard title="Choose a new password" intro="Enter the six-digit code from your password reset email." showSessionControls={false} showNavigation={false}>
      {state.ok ? (
        <>
          <Banner kind="ok">{state.message}</Banner>
          <p className="text-sm text-muted-foreground">Your current browser session was not changed. If another account is already signed in here, sign it out before signing in with this account.</p>
          <Link href="/login" className="font-semibold text-accent hover:underline" data-continue>Open login in another browser/profile →</Link>
          <form action="/auth/logout?next=login" method="post" className="mt-4"><button type="submit" className="rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent">Sign out of this browser and go to login</button></form>
        </>
      ) : (
        <form action={action} noValidate data-reset-form>
          {state.error && <Banner kind="error">{state.error}</Banner>}
          <Field label="Account email" name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} defaultValue={state.values?.email} error={state.fields?.email} />
          <Field label="Six-digit reset code" name="token" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} defaultValue={state.values?.token} error={state.fields?.code} />
          <PasswordField label="New password" name="password" autoComplete="new-password" maxLength={72} error={state.fields?.password}
            hint="At least 10 characters, mixing three of: lowercase, uppercase, numbers, symbols." />
          <PasswordField label="Confirm new password" name="confirm" autoComplete="new-password" maxLength={72} error={state.fields?.confirm} />
          <Submit pending={pending}>Save new password</Submit>
        </form>
      )}
      {!state.ok && <p className="mt-4 text-sm text-muted-foreground">Need another code? <Link href="/forgot-password" className="font-semibold text-accent hover:underline">Request a new one</Link>.</p>}
    </AuthCard>
  );
}
