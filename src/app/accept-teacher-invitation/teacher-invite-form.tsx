"use client";
import { useActionState } from "react";
import Link from "next/link";
import { acceptTeacherInvitation, type FormState } from "@/server/actions/auth";
import { AuthCard, Banner, Field, Submit } from "@/ui/auth/form-bits";
import { PasswordField } from "@/ui/auth/password-field";

export function TeacherInviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptTeacherInvitation, {});
  return (
    <AuthCard
      title="Activate your teacher account"
      intro="You've been invited to teach on HeapHop. Enter the six-digit invitation code from the email and choose your password."
      showSessionControls={false}
      showNavigation={false}
    >
      {state.ok ? (
        <>
          <Banner kind="ok">{state.message}</Banner>
          <p className="text-sm text-muted-foreground">
            To use this browser for the teacher account, first sign out of any HeapHop account already open here.
            Otherwise, open HeapHop in a separate browser profile and sign in with your teacher email.
          </p>
          <Link href="/login?next=%2Fteacher" className="font-semibold text-accent hover:underline" data-continue>
            Go to teacher login →
          </Link>
          <form action="/auth/logout?next=teacher" method="post" className="mt-4">
            <button type="submit" className="rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent">
              Sign out of this account and continue to teacher login
            </button>
          </form>
        </>
      ) : (
        <form action={action} noValidate data-teacher-invite-accept-form>
          {state.error && <Banner kind="error">{state.error}</Banner>}
          <Field label="Teacher email" name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} defaultValue={state.values?.email} error={state.fields?.email} />
          <Field label="Six-digit invitation code" name="token" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} defaultValue={state.values?.token} error={state.fields?.code} />
          <PasswordField label="Create password" name="password" autoComplete="new-password" maxLength={72} error={state.fields?.password}
            hint="At least 10 characters, mixing three of: lowercase, uppercase, numbers, symbols." />
          <PasswordField label="Confirm password" name="confirm" autoComplete="new-password" maxLength={72} error={state.fields?.confirm} />
          <Submit pending={pending}>Accept invitation and set password</Submit>
        </form>
      )}
      {!state.ok && (
        <p className="mt-4 text-sm text-muted-foreground">
          Already accepted the invitation but need to set or change your password? <Link href="/forgot-password" className="font-semibold text-accent hover:underline">Request a password code</Link>.
        </p>
      )}
    </AuthCard>
  );
}
