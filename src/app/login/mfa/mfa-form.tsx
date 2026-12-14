"use client";
import { useActionState, useState } from "react";
import { redeemRecoveryCode, verifyMfa, type FormState } from "@/server/actions/auth";
import { AuthCard, Banner, Field, Submit } from "@/ui/auth/form-bits";

export function MfaForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyMfa, {});
  const [recovery, redeem, redeeming] = useActionState<FormState, FormData>(redeemRecoveryCode, {});
  const [lost, setLost] = useState(false);
  if (lost) {
    return (
      <AuthCard title="Use a recovery code" intro="Type one of the recovery codes you saved when you set up two-factor sign-in. Each code works once.">
        <form action={redeem} noValidate data-recovery-form>
          {recovery.error && <Banner kind="error">{recovery.error}</Banner>}
          <Field label="Recovery code" name="recoveryCode" autoComplete="off" maxLength={11} hint="It looks like XXXXX-XXXXX." error={recovery.fields?.recoveryCode} />
          <Submit pending={redeeming}>Use code</Submit>
        </form>
        <p className="mt-4 text-sm text-muted-foreground">After this you&apos;ll set up a new authenticator straight away.</p>
        <button type="button" onClick={() => setLost(false)} className="mt-3 text-sm font-semibold text-accent hover:underline">Back to the 6-digit code</button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Enter your code" intro="Open your authenticator app and type the 6-digit code for HeapHop.">
      <form action={action} noValidate data-mfa-form>
        {state.error && <Banner kind="error">{state.error}</Banner>}
        <input type="hidden" name="next" value={next} />
        <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={state.fields?.code} />
        <Submit pending={pending}>Continue</Submit>
      </form>
      <button type="button" onClick={() => setLost(true)} className="mt-4 text-sm font-semibold text-accent hover:underline" data-lost-authenticator>
        Lost your authenticator?
      </button>
    </AuthCard>
  );
}
