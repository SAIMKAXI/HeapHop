"use client";
import { useActionState } from "react";
import type { FormState } from "@/server/actions/auth";
import { createTeacher } from "@/server/actions/admin";
import { Banner } from "@/ui/auth/form-bits";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";
import { card, primaryButton, validatedField } from "@/ui/styles";

export function CreateTeacherForm({ universities }: { universities: University[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createTeacher, {});
  return (
    <section className={card} data-admin-create-teacher>
      {state.error && <Banner kind="error">{state.error}</Banner>}
      {state.ok && <Banner kind="ok">{state.message}</Banner>}
      <form action={action} className="grid gap-4 md:grid-cols-2" data-create-teacher-form>
        <div>
          <label htmlFor="teacher-full-name" className="mb-1.5 block text-sm font-semibold">Teacher name</label>
          <input id="teacher-full-name" name="fullName" required minLength={2} maxLength={80} autoComplete="name"
            defaultValue={state.values?.fullName ?? ""} aria-invalid={Boolean(state.fields?.fullName)}
            className={validatedField} placeholder="Full name" />
          {state.fields?.fullName && <p className="mt-1 text-xs text-danger">{state.fields.fullName}</p>}
        </div>
        <div>
          <label htmlFor="teacher-email" className="mb-1.5 block text-sm font-semibold">Email address</label>
          <input id="teacher-email" name="email" type="email" required maxLength={254} autoComplete="email" spellCheck={false}
            defaultValue={state.values?.email ?? ""} aria-invalid={Boolean(state.fields?.email)}
            className={validatedField} placeholder="teacher@example.com" />
          {state.fields?.email && <p className="mt-1 text-xs text-danger">{state.fields.email}</p>}
        </div>
        <div className="md:col-span-2">
          <UniversityPicker universities={universities} label="University or college" name="university"
            defaultValue={state.values?.university ?? ""} error={state.fields?.university} maxLength={120} />
        </div>
        <div>
          <label htmlFor="teacher-initial-password" className="mb-1.5 block text-sm font-semibold">Initial password</label>
          <input id="teacher-initial-password" name="initialPassword" type="password" required minLength={10} maxLength={72}
            autoComplete="new-password" className={validatedField} aria-invalid={Boolean(state.fields?.password)} />
          {state.fields?.password && <p className="mt-1 text-xs text-danger">{state.fields.password}</p>}
          <p className="mt-1 text-xs text-muted-foreground">Use a different password for every teacher.</p>
        </div>
        <div>
          <label htmlFor="teacher-confirm-password" className="mb-1.5 block text-sm font-semibold">Confirm initial password</label>
          <input id="teacher-confirm-password" name="confirmInitialPassword" type="password" required minLength={10} maxLength={72}
            autoComplete="new-password" className={validatedField} aria-invalid={Boolean(state.fields?.confirm)} />
          {state.fields?.confirm && <p className="mt-1 text-xs text-danger">{state.fields.confirm}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button type="submit" disabled={pending} className={primaryButton + " disabled:cursor-wait disabled:opacity-50"}>
            {pending ? "Creating account…" : "Create teacher account"}
          </button>
          <p className="text-xs text-muted-foreground">Share the initial password separately. At first login the teacher must set a new password and turn on two-factor authentication before using HeapHop. Verify the email against your official staff records first.</p>
        </div>
      </form>
    </section>
  );
}
