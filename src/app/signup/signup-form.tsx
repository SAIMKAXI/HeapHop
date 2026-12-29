"use client";

import { useActionState, useEffect, useState } from "react";
import { signUp, type FormState } from "@/server/actions/auth";
import { cleanEmail, cleanName, passwordProblem, LIMITS } from "@/server/validate";
import { COUNTRIES } from "@/server/countries";
import { PasswordField } from "@/ui/auth/password-field";
import { AuthCard, Banner, Field, Submit } from "@/ui/auth/form-bits";
import { Captcha } from "@/ui/auth/captcha";
import { SignupAside } from "@/ui/auth/signup-aside";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";

type StepErrors = Partial<Record<"fullName" | "email" | "password" | "confirm", string>>;

function CountryPicker({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <div className="mb-4">
      <label htmlFor="f-countryCode" className="mb-1.5 block text-sm font-semibold">Country or territory</label>
      <select
        id="f-countryCode"
        name="countryCode"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "f-countryCode-err" : "f-countryCode-hint"}
        className="w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-base outline-none transition-colors focus:border-accent aria-invalid:border-danger sm:text-sm lg:py-2"
        data-country-picker
      >
        <option value="">Select your country</option>
        {COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
      </select>
      {error
        ? <p id="f-countryCode-err" className="mt-1 text-xs text-danger" data-field-error="countryCode">{error}</p>
        : <p id="f-countryCode-hint" className="mt-1 text-xs text-muted-foreground">Choose where your institution is located.</p>}
    </div>
  );
}

export function SignupForm({ universities, captchaSiteKey }: { universities: University[]; captchaSiteKey?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, {});
  const [step, setStep] = useState<1 | 2>(1);
  const [countryCode, setCountryCode] = useState(state.values?.countryCode ?? "");
  const [localErrors, setLocalErrors] = useState<StepErrors>({});

  // Server-side checks (for example, a breached password) can still reject step 1
  // after the visitor has moved to step 2. Return them to the panel with the error.
  useEffect(() => {
    if (state.fields?.fullName || state.fields?.email || state.fields?.password || state.fields?.confirm) {
      setStep(1);
    } else if (state.fields?.countryCode || state.fields?.university) {
      setStep(2);
    }
  }, [state.fields]);

  if (state.ok) {
    return (
      <AuthCard title="Check your email">
        <Banner kind="ok">{state.message}</Banner>
        <p className="text-sm text-muted-foreground">The link opens HeapHop and signs you in. It can take a minute to arrive; check spam too.</p>
      </AuthCard>
    );
  }

  const v = state.values ?? {};
  const goToStepTwo = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const fullName = cleanName(data.get("fullName"));
    const email = cleanEmail(data.get("email"));
    const password = data.get("password");
    const confirm = data.get("confirm");
    const errors: StepErrors = {};
    if (fullName.error) errors.fullName = fullName.error;
    if (email.error) errors.email = email.error;
    const passwordError = passwordProblem(password, email.value);
    if (passwordError) errors.password = passwordError;
    if (confirm !== password) errors.confirm = "The two passwords don't match.";
    setLocalErrors(errors);
    if (Object.keys(errors).length === 0) setStep(2);
  };

  return (
    <AuthCard
      aside={<SignupAside />}
      title="Create your account"
      intro={<>Already have one? <a href="/login" className="font-semibold text-accent hover:underline">Log in</a></>}
    >
      <form
        action={action}
        noValidate
        data-signup-form
        onSubmit={(event) => {
          if (step === 1) {
            event.preventDefault();
            goToStepTwo(event.currentTarget);
          }
        }}
      >
        {state.error && <Banner kind="error">{state.error}</Banner>}

        <div className="mb-5 flex items-center justify-between gap-3" aria-live="polite">
          <p className="text-xs font-semibold text-muted-foreground" data-signup-step-label>Step {step} of 2</p>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className={"h-1.5 w-8 rounded-full transition-colors " + (step === 1 ? "bg-accent" : "bg-accent/25")} />
            <span className={"h-1.5 w-8 rounded-full transition-colors " + (step === 2 ? "bg-accent" : "bg-accent/25")} />
          </div>
        </div>

        <div className="overflow-hidden" data-signup-viewport>
          <div
            className="flex w-[200%] items-stretch transition-transform duration-500 ease-out motion-reduce:transition-none"
            data-signup-track
            style={{ transform: step === 1 ? "translateX(0)" : "translateX(-50%)" }}
          >
            <section
              className="min-h-[430px] w-1/2 shrink-0"
              aria-label="Account details"
              aria-hidden={step !== 1}
              inert={step !== 1}
              data-signup-step="1"
            >
              <Field label="Full name" name="fullName" autoComplete="name" maxLength={LIMITS.name[1]} defaultValue={v.fullName}
                error={localErrors.fullName ?? state.fields?.fullName} />
              <Field label="Email" name="email" type="email" inputMode="email" autoComplete="email" maxLength={LIMITS.email}
                defaultValue={v.email} error={localErrors.email ?? state.fields?.email} />
              <PasswordField label="Password" name="password" autoComplete="new-password" maxLength={72}
                error={localErrors.password ?? state.fields?.password}
                hint="At least 10 characters, mixing three of: lowercase, uppercase, numbers, symbols." />
              <PasswordField label="Retype password" name="confirm" autoComplete="new-password" maxLength={72}
                error={localErrors.confirm ?? state.fields?.confirm} />
              <button
                type="button"
                onClick={(event) => goToStepTwo(event.currentTarget.form!)}
                className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                data-signup-next
              >
                Next <span aria-hidden="true">→</span>
              </button>
            </section>

            <section
              className="min-h-[430px] w-1/2 shrink-0"
              aria-label="Education details"
              aria-hidden={step !== 2}
              inert={step !== 2}
              data-signup-step="2"
            >
              <CountryPicker value={countryCode} onChange={setCountryCode} error={state.fields?.countryCode} />
              <UniversityPicker
                key={countryCode || "no-country"}
                universities={countryCode === "PK" ? universities : []}
                label="University or college"
                name="university"
                maxLength={LIMITS.university[1]}
                defaultValue={v.university}
                error={state.fields?.university}
                searchHint={countryCode && countryCode !== "PK"
                  ? "Enter the full name of your institution. You can continue even when it is not in our catalogue."
                  : undefined}
              />
              <p className="mb-4 -mt-2 text-xs leading-relaxed text-muted-foreground">
                Can&apos;t find your institution? Type its full name and keep it. You can still create your account.
              </p>
              <Captcha siteKey={captchaSiteKey} resetSignal={state} />
              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={pending}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border-2 border-card-border px-5 py-2 text-sm font-semibold transition-colors hover:border-accent disabled:opacity-50"
                  data-signup-back
                >
                  Back
                </button>
                <div className="min-w-0 flex-1">
                  <Submit pending={pending}>Create account</Submit>
                </div>
              </div>
            </section>
          </div>
        </div>
      </form>
    </AuthCard>
  );
}
