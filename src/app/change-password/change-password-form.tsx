"use client";
import { useActionState } from "react";
import { changeTeacherPassword, type FormState } from "@/server/actions/auth";
import { AuthCard, Banner, Field, Submit } from "@/ui/auth/form-bits";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changeTeacherPassword, {});
  return (
    <AuthCard title="Secure your teacher account" intro="Before opening your teacher workspace, replace the initial password with a private password only you know." showSessionControls={false} showNavigation={false}>
      {state.error && <Banner kind="error">{state.error}</Banner>}
      <form action={action} noValidate data-teacher-password-change>
        <Field label="New password" name="password" type="password" autoComplete="new-password" maxLength={72}
          error={state.fields?.password} hint="At least 10 characters, mixing three of lowercase, uppercase, numbers and symbols. Do not reuse your initial password." />
        <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" maxLength={72} error={state.fields?.confirm} />
        <Submit pending={pending}>Save new password</Submit>
      </form>
    </AuthCard>
  );
}
