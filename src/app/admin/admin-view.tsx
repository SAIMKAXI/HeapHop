"use client";
import { useActionState, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, GraduationCap, Plus, Trash2, Users } from "lucide-react";
import type { FormState } from "@/server/actions/auth";
import {
  addUniversity, createTeacher, deleteTeacher, deleteUser, mergeUniversity,
  resetTeacherMfa, setDisabled, setTeacherDisabled,
} from "@/server/actions/admin";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";
import type { AdminStats, AdminUser } from "@/server/queries/admin";
import { AuditLog } from "./audit-log";
import { validatedField } from "@/ui/styles";

const card = "rounded-2xl border border-card-border bg-card p-5 shadow-sm";
const button = "inline-flex min-h-10 items-center justify-center rounded-full border border-card-border px-3 py-1 text-xs font-semibold hover:border-accent disabled:opacity-50";

function ReviewNames({ items, universities }: { items: AdminStats["to_review"]; universities: University[] }) {
  const [merged, merge, merging] = useActionState<FormState, FormData>(mergeUniversity, {});
  const [added, add, adding] = useActionState<FormState, FormData>(addUniversity, {});
  const last = [merged, added].find((s) => s.error || s.ok);
  return (
    <details className={card + " mt-5"} data-admin-review>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">University names to review</h2>
          <p className="mt-1 text-sm text-muted-foreground">Review spellings that do not match a listed university.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-card-border px-3 py-2 text-xs font-semibold">
          {items.length} to review <ChevronDown size={15} aria-hidden="true" />
        </span>
      </summary>
      <div className="mt-4 border-t border-card-border pt-4">
        <p className="text-sm text-muted-foreground">Merging or adding a name also matches anyone who types it later.</p>
        {last?.error && <div className="mt-3"><Banner kind="error">{last.error}</Banner></div>}
        {last?.ok && <div className="mt-3"><Banner kind="ok">{last.message}</Banner></div>}
        {items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground" data-review-empty>Nothing to review. Every account is matched to a listed university.</p> : (
          <ul className="mt-3 divide-y divide-card-border">
            {items.map((r) => (
              <li key={r.spelling} className="grid gap-3 py-3 md:grid-cols-[1fr_1.4fr_1.2fr]" data-review-row={r.spelling}>
                <p className="pt-2 text-sm"><span className="font-semibold">{r.spelling}</span> <span className="text-muted-foreground">· {r.count} {r.count === 1 ? "account" : "accounts"}</span></p>
                <form action={merge} className="flex items-start gap-2" data-merge-form>
                  <input type="hidden" name="spelling" value={r.spelling} />
                  <div className="flex-1"><UniversityPicker universities={universities} label={"Merge “" + r.spelling + "” into"} name="targetName" idName="target" allowUnlisted={false} compact /></div>
                  <button type="submit" disabled={merging} className={button + " mt-2"}>Merge</button>
                </form>
                <form action={add} className="flex items-start gap-2" data-add-form>
                  <input type="hidden" name="spelling" value={r.spelling} />
                  <label className="sr-only" htmlFor={"add-" + r.spelling}>Name to add for “{r.spelling}”</label>
                  <input id={"add-" + r.spelling} name="name" defaultValue={r.spelling} maxLength={120} required className="w-full flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-accent" />
                  <button type="submit" disabled={adding} className={button + " mt-2 whitespace-nowrap"}>Add as new</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function CreateTeacherSection({ universities }: { universities: University[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createTeacher, {});
  return (
    <details className={card + " mt-5"} data-admin-create-teacher>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Teacher access</p>
          <h2 className="mt-1 font-semibold">Create teacher account</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Create a teacher login with an initial password. Teachers cannot register themselves.</p>
        </div>
        <span className="inline-flex min-h-10 items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent">
          <Plus size={16} aria-hidden="true" /> Create teacher
        </span>
      </summary>
      <div className="mt-4 border-t border-card-border pt-4">
        <span className="inline-flex rounded-full border border-card-border px-3 py-1 text-xs font-semibold">Admin only</span>
        {state.error && <div className="mt-3"><Banner kind="error">{state.error}</Banner></div>}
        {state.ok && <div className="mt-3"><Banner kind="ok">{state.message}</Banner></div>}
        <form action={action} className="mt-4 grid gap-3 md:grid-cols-2" data-create-teacher-form>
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
            <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:cursor-wait disabled:opacity-50">
              {pending ? "Creating account…" : "Create teacher account"}
            </button>
            <p className="text-xs text-muted-foreground">Share the initial password separately. At first login the teacher must set a new password and turn on two-factor authentication before using HeapHop. Verify the email against your official staff records first.</p>
          </div>
        </form>
      </div>
    </details>
  );
}

function DeleteAccountControl({ user, teachers, receivers, action, pending }: {
  user: AdminUser;
  teachers: boolean;
  receivers: AdminUser[];
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-delete-row={user.email}
        title={"Delete " + user.email}
        aria-label={"Delete account " + user.email}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? "delete-account-" + user.id : undefined}
        onClick={() => setOpen(true)}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-danger/40 text-danger transition hover:border-danger hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
      >
        <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
        <span className="sr-only">Delete account</span>
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        >
          <div
            id={"delete-account-" + user.id}
            role="dialog"
            aria-modal="true"
            aria-label={"Confirm deletion of " + user.email}
            className="max-h-[calc(100dvh-2rem)] w-full max-w-72 overflow-y-auto rounded-xl border border-danger/40 bg-card p-3 shadow-2xl"
          >
            <form action={action} data-delete-confirmation={user.email} className="space-y-2">
              <input type="hidden" name="userId" value={user.id} />
              <h2 className="text-sm font-semibold">Confirm account deletion</h2>
              {teachers ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    First, <span className="break-all font-semibold">{user.email}</span>&apos;s classrooms (with their enrolled students), lessons and files move to the teacher you choose. Then this account is permanently deleted. It cannot be undone.
                  </p>
                  {receivers.length ? (
                    <label className="block text-xs font-semibold">Give everything to
                      <select name="receiverId" required defaultValue="" className="mt-1 min-h-10 w-full rounded-lg border border-card-border bg-background px-2 py-1.5 text-xs" data-receiver-select>
                        <option value="" disabled>Choose a teacher…</option>
                        {receivers.map((receiver) => <option key={receiver.id} value={receiver.id}>{receiver.full_name} ({receiver.email})</option>)}
                      </select>
                    </label>
                  ) : (
                    <div className="space-y-2" data-no-receiver>
                      <p className="rounded-lg bg-danger/10 p-2 text-xs font-semibold text-danger">
                        There is no other active teacher to receive this content. Deleting now permanently deletes ALL of this teacher&apos;s classrooms (their students lose access), lessons and uploaded files, together with the account.
                      </p>
                      <label className="flex items-start gap-2 text-xs font-semibold">
                        <input type="checkbox" name="deleteEverything" value="yes" required className="mt-0.5" data-delete-everything />
                        I understand: delete this teacher and everything they created. To keep their content, create or enable another teacher first.
                      </label>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">This permanently deletes <span className="break-all font-semibold">{user.email}</span> and everything stored with it. It cannot be undone.</p>
              )}
              <label className="block text-xs font-semibold">Retype this email to confirm
                <input name="confirmEmail" type="email" autoComplete="off" spellCheck={false} placeholder={user.email} autoFocus className="mt-1 min-h-10 w-full rounded-lg border border-card-border bg-background px-2 py-1.5 text-xs" />
              </label>
              <button type="submit" disabled={pending} className="inline-flex min-h-10 w-full items-center justify-center rounded-full bg-danger px-3 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
                {teachers ? (receivers.length ? "Transfer and delete" : "Delete everything") : "Delete account"}
              </button>
              <button type="button" onClick={close} className={button + " w-full"}>
                Cancel
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

function AccountsSection({ me, rows, teachers }: { me: string; rows: AdminUser[]; teachers: boolean }) {
  // A departing teacher's content goes to another active teacher before deletion.
  const receivers = (id: string) => rows.filter((row) => row.id !== id && row.role === "teacher" && !row.disabled);
  const disableAction = teachers ? setTeacherDisabled : setDisabled;
  const deleteAction = teachers ? deleteTeacher : deleteUser;
  const [state, action, pending] = useActionState<FormState, FormData>(disableAction, {});
  const [delState, delAction, delPending] = useActionState<FormState, FormData>(deleteAction, {});
  const [mfaState, mfaAction, mfaPending] = useActionState<FormState, FormData>(resetTeacherMfa, {});
  return (
    <section className="mt-4" data-admin-teachers={teachers ? "" : undefined} data-admin-users={!teachers ? "" : undefined}>
      {state.error && <div className="mt-3"><Banner kind="error">{state.error}</Banner></div>}
      {state.ok && <div className="mt-3"><Banner kind="ok">{state.message}</Banner></div>}
      {delState.error && <div className="mt-3" data-delete-banner><Banner kind="error">{delState.error}</Banner></div>}
      {delState.ok && <div className="mt-3" data-delete-banner><Banner kind="ok">{delState.message}</Banner></div>}
      {mfaState.error && <div className="mt-3" data-mfa-reset-banner><Banner kind="error">{mfaState.error}</Banner></div>}
      {mfaState.ok && <div className="mt-3" data-mfa-reset-banner><Banner kind="ok">{mfaState.message}</Banner></div>}
      {rows.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-card-border px-4 py-8 text-center text-sm text-muted-foreground">No {teachers ? "teacher" : "user"} accounts yet.</p> : (
        <div className="overflow-x-auto max-md:overflow-visible">
          <table className="w-full text-left text-sm max-md:block">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground max-md:hidden">
              <tr className="border-b border-card-border">
                <th className="py-3 pr-4 font-semibold">Name</th>
                <th className="pr-4 font-semibold">Email</th>
                <th className="pr-4 font-semibold">University</th>
                <th className="pr-4 font-semibold">Joined</th>
                <th className="pr-4 font-semibold">Status</th>
                <th className="pr-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {rows.map((u) => (
                <tr key={u.id} className="border-b border-card-border last:border-0 max-md:mb-3 max-md:flex max-md:flex-col max-md:gap-2 max-md:rounded-xl max-md:border max-md:bg-background/30 max-md:p-3" data-user-row={u.email} data-teacher-row={teachers ? u.email : undefined}>
                  <td className="py-3 pr-4 font-medium max-md:block max-md:p-0">{u.full_name}{u.role === "admin" && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">admin</span>}</td>
                  <td data-label="Email" className="max-w-56 break-all pr-4 text-muted-foreground max-md:block max-md:max-w-none max-md:p-0 before:content-[attr(data-label)] before:mr-1 before:text-[11px] before:font-semibold before:uppercase before:tracking-wide md:before:content-none">{u.email}</td>
                  <td data-label="University" className="max-w-48 pr-4 text-muted-foreground max-md:block max-md:max-w-none max-md:p-0 before:content-[attr(data-label)] before:mr-1 before:text-[11px] before:font-semibold before:uppercase before:tracking-wide md:before:content-none"><span className="block truncate" title={u.university}>{u.university || "—"}</span></td>
                  <td data-label="Joined" className="whitespace-nowrap pr-4 text-muted-foreground max-md:block max-md:p-0 before:content-[attr(data-label)] before:mr-1 before:text-[11px] before:font-semibold before:uppercase before:tracking-wide md:before:content-none">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="pr-4 max-md:block max-md:p-0">
                    <div className="flex min-w-32 items-center gap-3">
                      <span className={"inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold " + (u.disabled ? "text-danger" : "text-success")}>
                        <span className={"h-2 w-2 rounded-full " + (u.disabled ? "bg-danger" : "bg-success")} aria-hidden="true" />
                        {u.disabled ? "Disabled" : "Active"}
                      </span>
                      {u.id !== me ? (
                        <form action={action} className="inline-flex">
                          <input type="hidden" name="userId" value={u.id} />
                          <input type="hidden" name="disable" value={String(!u.disabled)} />
                          <button
                            type="submit"
                            role="switch"
                            disabled={pending}
                            aria-checked={!u.disabled}
                            aria-label={(u.disabled ? "Enable " : "Disable ") + u.email}
                            title={u.disabled ? "Enable account" : "Disable account"}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-50"
                          >
                            <span aria-hidden="true" className={"relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors " + (u.disabled ? "bg-card-border" : "bg-accent")}>
                              <span className={"block h-5 w-5 rounded-full bg-white shadow transition-transform " + (u.disabled ? "translate-x-0" : "translate-x-5")} />
                            </span>
                            <span className="sr-only">{u.disabled ? "Enable account" : "Disable account"}</span>
                          </button>
                        </form>
                      ) : <span className="whitespace-nowrap text-xs text-muted-foreground">Current admin</span>}
                    </div>
                    {u.reference && <p className="mt-1 font-mono text-xs text-muted-foreground" title="The reference code this account sees for review requests" data-user-reference>{u.reference}</p>}
                  </td>
                  <td className="py-3 pl-2 max-md:block max-md:p-0">
                    <div className="flex items-center justify-end gap-2 max-md:justify-start">
                      {teachers && u.id !== me && (
                        <details className="relative" data-mfa-reset-row={u.email}>
                          <summary className={button + " cursor-pointer list-none"}>Reset 2FA</summary>
                          <form action={mfaAction} className="absolute right-0 z-20 mt-2 w-64 max-w-[calc(100vw-3rem)] space-y-2 rounded-xl border border-card-border bg-card p-3 shadow-xl">
                            <input type="hidden" name="userId" value={u.id} />
                            <p className="text-xs text-muted-foreground">
                              Use this when <span className="break-all font-semibold">{u.email}</span> has lost their authenticator. They are signed out everywhere and set up a new one at their next sign-in. Check it is really them before you do this.
                            </p>
                            <label className="block text-xs font-semibold">Your own 6-digit code
                              <input name="adminCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="mt-1 min-h-10 w-full rounded-lg border border-card-border bg-background px-2 py-1.5 text-xs" />
                            </label>
                            <button type="submit" disabled={mfaPending} className="inline-flex min-h-10 w-full items-center justify-center rounded-full bg-accent px-3 py-1 text-xs font-semibold text-on-accent hover:opacity-90 disabled:opacity-50">Reset two-factor sign-in</button>
                          </form>
                        </details>
                      )}
                      {u.id !== me && (
                        <DeleteAccountControl
                          user={u}
                          teachers={teachers}
                          receivers={receivers(u.id)}
                          action={delAction}
                          pending={delPending}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function AccountManagement({ me, users, teachers }: { me: string; users: AdminUser[]; teachers: AdminUser[] }) {
  const [tab, setTab] = useState<"users" | "teachers">("users");
  const showingTeachers = tab === "teachers";
  return (
    <section className={card + " mt-5"} data-admin-accounts>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Manage accounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">User and teacher accounts are managed separately.</p>
        </div>
        <div className="inline-flex rounded-full border border-card-border bg-background p-1" role="tablist" aria-label="Account type">
          <button
            type="button"
            role="tab"
            id="admin-users-tab"
            aria-selected={!showingTeachers}
            aria-controls="admin-account-panel"
            onClick={() => setTab("users")}
            className={"inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition " + (!showingTeachers ? "bg-accent text-on-accent" : "text-muted-foreground hover:text-foreground")}
          >
            <Users size={15} aria-hidden="true" /> Users <span className="text-xs opacity-80">{users.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="admin-teachers-tab"
            aria-selected={showingTeachers}
            aria-controls="admin-account-panel"
            onClick={() => setTab("teachers")}
            className={"inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition " + (showingTeachers ? "bg-accent text-on-accent" : "text-muted-foreground hover:text-foreground")}
          >
            <GraduationCap size={15} aria-hidden="true" /> Teachers <span className="text-xs opacity-80">{teachers.length}</span>
          </button>
        </div>
      </div>
      <div id="admin-account-panel" role="tabpanel" aria-labelledby={showingTeachers ? "admin-teachers-tab" : "admin-users-tab"}>
        <AccountsSection me={me} rows={showingTeachers ? teachers : users} teachers={showingTeachers} />
      </div>
    </section>
  );
}

export function AdminView({ me, users, teachers, stats, universities }: {
  me: string; users: AdminUser[]; teachers: AdminUser[]; stats: AdminStats; universities: University[];
}) {
  const peak = Math.max(1, ...stats.signups_by_day.map((d) => d.count));
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Platform administration</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">Admin Panel</h1>
            <p className="mt-1 text-sm text-muted-foreground">Manage accounts, teacher access and platform activity.</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-card-border px-3 py-2 text-xs font-semibold text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" /> Admin access
          </span>
        </div>

        <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4" data-admin-stats>
          <div className={card}>
            <p className="text-sm text-muted-foreground">Accounts</p>
            <p className="mt-2 text-3xl font-bold" data-stat="users">{stats.users}</p>
          </div>
          <div className={card}>
            <p className="text-sm text-muted-foreground">Sign-ups, last 7 days</p>
            <p className="mt-2 text-3xl font-bold">{stats.last_7_days}</p>
          </div>
          <div className={card}>
            <p className="text-sm text-muted-foreground">Disabled accounts</p>
            <p className="mt-2 text-3xl font-bold">{stats.disabled}</p>
          </div>
        </section>

        <CreateTeacherSection universities={universities} />
        <AccountManagement me={me} users={users} teachers={teachers} />

        <section className="mt-6" aria-labelledby="admin-insights-heading">
          <div className="mb-3">
            <h2 id="admin-insights-heading" className="text-lg font-semibold">Platform insights</h2>
            <p className="mt-1 text-sm text-muted-foreground">Signup activity and account distribution.</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className={card}>
              <h3 className="font-semibold">Sign-ups per day <span className="font-normal text-muted-foreground">(30 days)</span></h3>
              <div className="mt-4 flex h-28 items-end gap-1" aria-label="Sign-ups per day">
                {stats.signups_by_day.length === 0 && <p className="text-sm text-muted-foreground">No sign-ups yet.</p>}
                {stats.signups_by_day.map((d) => <div key={d.day} title={d.day + ": " + d.count} className="min-w-2 flex-1 rounded-t bg-accent" style={{ height: (d.count / peak) * 100 + "%" }} />)}
              </div>
            </div>
            <div className={card}>
              <h3 className="font-semibold">Accounts by university</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {stats.by_university.slice(0, 8).map((u) => (
                  <li key={u.university} className="flex justify-between gap-3" data-university-count={u.university}>
                    <span className="truncate">{u.university}{u.listed === false && <span className="ml-2 text-xs text-muted">not listed</span>}</span>
                    <span className="font-semibold tabular-nums">{u.count}</span>
                  </li>
                ))}
                {stats.by_university.length === 0 && <li className="text-muted-foreground">No university data available yet.</li>}
              </ul>
            </div>
          </div>
        </section>

        <ReviewNames items={stats.to_review} universities={universities} />
        <AuditLog />
      </main>
    </div>
  );
}
