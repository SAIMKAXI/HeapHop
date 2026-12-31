"use client";

import { useActionState, useCallback, useEffect, useState, useTransition, useRef, type ReactNode } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Copy,
  GraduationCap,
  Globe2,
  KeyRound,
  Mail,
  Pencil,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import type { FormState } from "@/server/actions/auth";
import {
  changePassword,
  confirmMfa,
  createRecoveryCodes,
  removeMfa,
  startMfa,
  updateProfile,
  type MfaSetup,
  type RecoveryCodesState,
} from "@/server/actions/account";
import { AppHeader } from "@/ui/site/app-header";
import { Banner, Field, Submit } from "@/ui/auth/form-bits";
import { Captcha } from "@/ui/auth/captcha";
import { submitKeepingFields } from "@/ui/auth/keep-fields";
import { PasswordField } from "@/ui/auth/password-field";
import { CountryPicker } from "@/ui/auth/country-picker";
import { LIMITS } from "@/server/validate";
import { COUNTRIES } from "@/shared/countries";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";
import { primaryButton, secondaryButton } from "@/ui/styles";

type SettingsTab = "profile" | "security";

function Dialog({ title, description, onClose, children, testId }: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/65 p-4 backdrop-blur-sm"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      data-dialog-backdrop
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-dialog-title"
        tabIndex={-1}
        className="my-auto w-full max-w-md rounded-2xl border border-card-border bg-card p-5 shadow-2xl outline-none sm:p-6"
        data-dialog={testId}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="account-dialog-title" className="text-lg font-bold tracking-tight">{title}</h2>
            {description && <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-card-border text-muted-foreground transition-colors hover:border-accent hover:text-foreground">
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

function Detail({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-card-border bg-background/50 p-4">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 break-words text-sm font-semibold text-foreground" data-profile-value={label.toLowerCase().replaceAll(" ", "-")}>{value || "Not set"}</p>
        {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

export function AccountForms({
  email,
  fullName,
  countryCode,
  university,
  universities,
  admin,
  mfaFactorId,
  recoveryCodesLeft = null,
  mfaRequired = false,
  mfaPrompt = false,
  captchaSiteKey,
  continueTo = null,
}: {
  email: string;
  fullName: string;
  countryCode: string | null;
  university: string;
  universities: University[];
  admin: boolean;
  mfaFactorId: string | null;
  recoveryCodesLeft?: number | null;
  mfaRequired?: boolean;
  mfaPrompt?: boolean;
  captchaSiteKey?: string;
  continueTo?: string | null;
}) {
  const [tab, setTab] = useState<SettingsTab>(mfaPrompt ? "security" : "profile");
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftCountry, setDraftCountry] = useState(countryCode ?? "");
  const [activeFactorId, setActiveFactorId] = useState<string | null>(mfaFactorId);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [freshCodes, setFreshCodes] = useState<RecoveryCodesState | null>(null);
  const [creatingCodes, createCodesTransition] = useTransition();
  const [startingMfa, startMfaTransition] = useTransition();
  const [passwordDialog, setPasswordDialog] = useState(false);
  const [disableMfaDialog, setDisableMfaDialog] = useState(false);
  const [recoveryDialog, setRecoveryDialog] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [passwordChangeMessage, setPasswordChangeMessage] = useState("Your password has been updated.");

  const saveProfileAction = useCallback(async (previous: FormState, form: FormData) => {
    const result = await updateProfile(previous, form);
    if (result.ok) setEditingProfile(false);
    return result;
  }, []);
  const savePasswordAction = useCallback(async (previous: FormState, form: FormData) => {
    const result = await changePassword(previous, form);
    if (result.ok) {
      setPasswordDialog(false);
      setPasswordChangeMessage(result.message ?? "Your password has been updated.");
      setPasswordChanged(true);
    }
    return result;
  }, []);
  const confirmMfaAction = useCallback(async (previous: RecoveryCodesState, form: FormData) => {
    const result = await confirmMfa(previous, form);
    if (result.ok && setup?.factorId) {
      setActiveFactorId(setup.factorId);
      setSetup(null);
    }
    return result;
  }, [setup]);
  const disableMfaAction = useCallback(async (previous: FormState, form: FormData) => {
    const result = await removeMfa(previous, form);
    if (result.ok) {
      setDisableMfaDialog(false);
      setActiveFactorId(null);
    }
    return result;
  }, []);

  const [profile, saveProfile, savingProfile] = useActionState<FormState, FormData>(saveProfileAction, {});
  const [pw, savePw, savingPw] = useActionState<FormState, FormData>(savePasswordAction, {});
  const [mfa, confirmCode, confirming] = useActionState<RecoveryCodesState, FormData>(confirmMfaAction, {});
  const [removal, removeMfaAction, removingMfa] = useActionState<FormState, FormData>(disableMfaAction, {});
  const savedName = profile.values?.fullName ?? fullName;
  const savedUniversity = profile.values?.university ?? university;
  const savedCountry = profile.values?.countryCode ?? countryCode ?? "";
  const countryName = COUNTRIES.find((item) => item.code === savedCountry)?.name ?? "Not set";
  const mfaOn = Boolean(activeFactorId);
  const shownCodes = freshCodes?.codes ?? mfa.codes;


  const beginProfileEdit = () => {
    setDraftCountry(savedCountry);
    setEditingProfile(true);
  };
  const createRecoveryCodesNow = () => {
    createCodesTransition(async () => setFreshCodes(await createRecoveryCodes()));
  };
  const navClass = (active: boolean) =>
    "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
    (active ? "bg-accent/12 text-foreground ring-1 ring-inset ring-accent/25" : "text-muted-foreground hover:bg-card-border/40 hover:text-foreground");

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-12">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">Account</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Settings</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">Manage your profile and keep your HeapHop account secure.</p>
          </div>
          <a href={continueTo ?? "/learn"} className={secondaryButton + " gap-2"}>
            Back to HeapHop <ChevronRight size={15} aria-hidden />
          </a>
        </div>

        {mfaPrompt && !mfaOn && tab === "security" && (
          <div className="mb-5" data-mfa-required>
            <Banner kind="error">Your account must use two-factor authentication. Set up an authenticator app before opening your staff workspace.</Banner>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-8">
          <nav aria-label="Account settings" className="grid h-fit grid-cols-2 gap-1 rounded-2xl border border-card-border bg-card p-2 lg:block">
            <button type="button" onClick={() => setTab("profile")} className={navClass(tab === "profile")}
              aria-current={tab === "profile" ? "page" : undefined} data-settings-tab="profile">
              <UserRound size={17} aria-hidden /> Profile
            </button>
            <button type="button" onClick={() => setTab("security")} className={navClass(tab === "security")}
              aria-current={tab === "security" ? "page" : undefined} data-settings-tab="security">
              <ShieldCheck size={17} aria-hidden /> Security
            </button>
          </nav>

          <div className="min-w-0">
            {tab === "profile" ? (
              <div className="space-y-5">
                <section data-account-profile className="rounded-2xl border border-card-border bg-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-bold">Profile</h2>
                      <p className="mt-1 text-sm text-muted-foreground">The details associated with your HeapHop account.</p>
                    </div>
                    {!editingProfile && (
                      <button type="button" onClick={beginProfileEdit} className={secondaryButton + " gap-2"} data-edit-profile>
                        <Pencil size={15} aria-hidden /> Edit profile
                      </button>
                    )}
                  </div>

                  {profile.error && !editingProfile && <div className="mt-4"><Banner kind="error">{profile.error}</Banner></div>}
                  {profile.ok && !editingProfile && <div className="mt-4"><Banner kind="ok">Your profile has been updated.</Banner></div>}

                  {!editingProfile ? (
                    <div className="mt-5">
                      <div className="mb-5 flex items-center gap-3">
                        <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-lg font-bold text-accent" aria-hidden>
                          {(savedName.trim()[0] ?? "H").toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{savedName}</p>
                          <p className="truncate text-sm text-muted-foreground">{email}</p>
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Detail icon={<Globe2 size={17} />} label="Country" value={countryName}
                          hint={savedCountry ? "Your institution's country." : "Add your country to complete your profile."} />
                        <Detail icon={<GraduationCap size={17} />} label="University or college" value={savedUniversity} />
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={submitKeepingFields(saveProfile)} noValidate className="mt-5 border-t border-card-border pt-5" data-profile-edit-form>
                      <Field label="Full name" name="fullName" autoComplete="name" maxLength={LIMITS.name[1]}
                        defaultValue={savedName} error={profile.fields?.fullName} />
                      <CountryPicker value={draftCountry} onChange={setDraftCountry} error={profile.fields?.countryCode} />
                      <UniversityPicker
                        universities={draftCountry === "PK" ? universities : []}
                        countryCode={draftCountry}
                        label="University or college"
                        name="university"
                        maxLength={LIMITS.university[1]}
                        defaultValue={savedUniversity}
                        error={profile.fields?.university}
                        searchHint={draftCountry && draftCountry !== "PK"
                          ? "Search the global university directory, or enter your institution manually if it is not listed."
                          : undefined}
                      />
                      {profile.error && <Banner kind="error">{profile.error}</Banner>}
                      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                        <button type="button" onClick={() => setEditingProfile(false)} disabled={savingProfile}
                          className={secondaryButton}>Cancel</button>
                        <button type="submit" disabled={savingProfile}
                          className={primaryButton}>{savingProfile ? "Saving…" : "Save changes"}</button>
                      </div>
                    </form>
                  )}
                </section>

                <section className="rounded-2xl border border-card-border bg-card p-5 sm:p-6" data-account-email>
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><Mail size={18} aria-hidden /></span>
                    <div className="min-w-0">
                      <h2 className="font-semibold">Sign-in email</h2>
                      <p className="mt-1 break-all text-sm font-medium">{email}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">This address is used to sign in and receive account-related messages.</p>
                    </div>
                  </div>
                </section>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-bold">Security</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Manage how you sign in and protect your account.</p>
                </div>

                <section data-account-password className="rounded-2xl border border-card-border bg-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><KeyRound size={18} aria-hidden /></span>
                      <div className="min-w-0">
                        <h3 className="font-semibold">Password</h3>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Change your sign-in password. Confirm your current password; other devices will need to sign in again when their current sessions expire.</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => setPasswordDialog(true)} className={secondaryButton + " shrink-0"} data-change-password>
                      Change password
                    </button>
                  </div>
                  {passwordChanged && <div className="mt-4" data-password-changed><Banner kind="ok">{passwordChangeMessage}</Banner></div>}
                </section>

                <section data-account-mfa className="rounded-2xl border border-card-border bg-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><ShieldCheck size={18} aria-hidden /></span>
                      <div className="min-w-0">
                        <h3 className="font-semibold">Two-factor authentication</h3>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Add a second step to sign-in with a code from your authenticator app.</p>
                      </div>
                    </div>
                    {mfaOn ? (
                      <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-success/30 bg-success-dim px-3 text-xs font-semibold text-success" data-mfa-status>
                        <CheckCircle2 size={14} aria-hidden /> Enabled
                      </span>
                    ) : (
                      <span className="inline-flex min-h-8 items-center rounded-full border border-card-border px-3 text-xs font-semibold text-muted-foreground" data-mfa-status>Not enabled</span>
                    )}
                  </div>

                  {mfaOn ? (
                    <div className="mt-4 border-t border-card-border pt-4">
                      {mfa.ok ? <Banner kind="ok">{mfa.message}</Banner> : <p className="text-sm text-success">Your account asks for an authenticator code when you sign in.</p>}
                      {mfaRequired && <p className="mt-2 text-xs leading-relaxed text-muted-foreground" data-mfa-locked>Two-factor authentication is required for staff accounts and can&apos;t be turned off.</p>}
                      {mfa.ok && mfaRequired && continueTo && (
                        <a href={continueTo} className={primaryButton + " mt-4 gap-2"} data-mfa-continue>
                          Continue to workspace <ChevronRight size={15} aria-hidden />
                        </a>
                      )}

                      {admin && (
                        <div className="mt-5 rounded-xl border border-card-border p-4" data-recovery-codes>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h4 className="text-sm font-semibold">Recovery codes</h4>
                              {shownCodes ? (
                                <p className="mt-1 text-xs text-muted-foreground">Save these somewhere safe. Each code works once and won&apos;t be shown again.</p>
                              ) : (
                                <p className="mt-1 text-xs text-muted-foreground" data-recovery-codes-left>
                                  {recoveryCodesLeft ? "You have " + recoveryCodesLeft + " unused recovery codes." : "No recovery codes are available."}
                                  {" "}Use one if you lose access to your authenticator.
                                </p>
                              )}
                            </div>
                            <button type="button" disabled={creatingCodes}
                              onClick={() => recoveryCodesLeft ? setRecoveryDialog(true) : createRecoveryCodesNow()}
                              className={secondaryButton + " shrink-0"} data-create-recovery-codes>
                              {creatingCodes ? "Please wait…" : shownCodes || recoveryCodesLeft ? "Replace codes" : "Create codes"}
                            </button>
                          </div>
                          {freshCodes?.error && <div className="mt-3"><Banner kind="error">{freshCodes.error}</Banner></div>}
                          {freshCodes?.message && <p className="mt-3 text-xs text-success">{freshCodes.message}</p>}
                          {shownCodes && (
                            <div className="mt-4 rounded-lg bg-background p-3">
                              <ol className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs sm:grid-cols-5" data-recovery-code-list>
                                {shownCodes.map((code) => <li key={code}>{code}</li>)}
                              </ol>
                              <button type="button" onClick={() => void navigator.clipboard?.writeText(shownCodes.join("\n"))}
                                className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-full border border-card-border px-3 text-xs font-semibold hover:border-accent">
                                <Copy size={13} aria-hidden /> Copy codes
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {!mfaRequired && activeFactorId && (
                        <button type="button" onClick={() => setDisableMfaDialog(true)}
                          className="mt-4 min-h-10 rounded-full border border-danger/40 px-4 text-sm font-semibold text-danger transition-colors hover:border-danger"
                          data-mfa-disable>
                          Turn off two-factor authentication
                        </button>
                      )}
                    </div>
                  ) : setup?.factorId ? (
                    <div className="mt-5 border-t border-card-border pt-5" data-mfa-enrollment>
                      <p className="text-sm leading-relaxed text-muted-foreground">Scan this code with an authenticator app, then enter the six-digit code it generates.</p>
                      {/* eslint-disable-next-line @next/next/no-img-element -- Supabase returns a data: SVG. */}
                      <img src={setup.qr} alt="QR code for your authenticator app" width={184} height={184} className="my-4 rounded-xl bg-white p-2" data-mfa-qr />
                      <p className="mb-4 text-xs text-muted-foreground">Can&apos;t scan? Enter this key: <code className="break-all font-mono text-foreground">{setup.secret}</code></p>
                      <form action={confirmCode} noValidate>
                        {mfa.error && <Banner kind="error">{mfa.error}</Banner>}
                        <input type="hidden" name="factorId" value={setup.factorId} />
                        <Field label="Authenticator code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={mfa.fields?.code} />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button type="button" className={secondaryButton} onClick={() => setSetup(null)}>Cancel setup</button>
                          <button type="submit" disabled={confirming} className={primaryButton}>{confirming ? "Verifying…" : "Verify and enable"}</button>
                        </div>
                      </form>
                    </div>
                  ) : (
                    <div className="mt-5 border-t border-card-border pt-5">
                      {setup?.error && <Banner kind="error">{setup.error}</Banner>}
                      <button type="button" disabled={startingMfa}
                        onClick={() => startMfaTransition(async () => setSetup(await startMfa()))}
                        className={primaryButton + " gap-2"} data-mfa-start>
                        <ShieldCheck size={15} aria-hidden /> {startingMfa ? "Preparing…" : "Set up authenticator"}
                      </button>
                      {mfaRequired && <p className="mt-3 text-xs text-muted-foreground">Required before your staff workspace can open.</p>}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      </main>

      {passwordDialog && (
        <Dialog title="Change password" description="Confirm your current password, then choose a new one." onClose={() => setPasswordDialog(false)} testId="password-dialog">
          <form onSubmit={submitKeepingFields(savePw)} noValidate data-password-change-form>
            {pw.error && <Banner kind="error">{pw.error}</Banner>}
            <PasswordField label="Current password" name="current" autoComplete="current-password" maxLength={200} error={pw.fields?.current} />
            <PasswordField label="New password" name="password" autoComplete="new-password" maxLength={72} error={pw.fields?.password}
              hint="At least 10 characters, mixing three of: lowercase, uppercase, numbers and symbols." />
            <PasswordField label="Retype new password" name="confirm" autoComplete="new-password" maxLength={72} error={pw.fields?.confirm} />
            <div className="mb-4 text-right">
              <a href="/forgot-password" className="text-xs font-semibold text-accent hover:underline">Forgot your current password?</a>
            </div>
            <Captcha siteKey={captchaSiteKey} resetSignal={pw} />
            <Submit pending={savingPw}>Update password</Submit>
          </form>
        </Dialog>
      )}

      {disableMfaDialog && activeFactorId && (
        <Dialog title="Turn off two-factor authentication?" description="This removes the authenticator requirement from your account and makes sign-in less secure." onClose={() => setDisableMfaDialog(false)} testId="disable-mfa-dialog">
          {removal.error && <Banner kind="error">{removal.error}</Banner>}
          <form action={removeMfaAction} data-mfa-remove-confirm>
            <input type="hidden" name="factorId" value={activeFactorId} />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setDisableMfaDialog(false)} className={secondaryButton}>Keep it on</button>
              <button type="submit" disabled={removingMfa}
                className="inline-flex min-h-10 items-center justify-center rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
                {removingMfa ? "Turning off…" : "Turn off MFA"}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {recoveryDialog && (
        <Dialog title="Replace recovery codes?" description="Any previous recovery codes will stop working. The new codes are shown only once, so save them somewhere safe." onClose={() => setRecoveryDialog(false)} testId="recovery-dialog">
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setRecoveryDialog(false)} className={secondaryButton}>Cancel</button>
            <button type="button" onClick={() => { setRecoveryDialog(false); createRecoveryCodesNow(); }}
              disabled={creatingCodes} className={primaryButton} data-recovery-confirm>
              {creatingCodes ? "Please wait…" : "Replace recovery codes"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
