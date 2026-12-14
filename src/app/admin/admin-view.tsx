"use client";
import { useActionState } from "react";
import type { FormState } from "@/server/actions/auth";
import {
  addUniversity, createTeacher, deleteTeacher, deleteUser, mergeUniversity,
  resetTeacherMfa, setDisabled, setTeacherDisabled,
} from "@/server/actions/admin";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";
import { AuditLog, type AuditEntry } from "./audit-log";

export interface AdminUser {
  id: string; full_name: string; email: string; university: string;
  role: string; disabled: boolean; created_at: string; reference?: string | null;
}
export interface AdminStats {
  users: number; disabled: number; last_7_days: number;
  signups_by_day: { day: string; count: number }[];
  by_university: { university: string; count: number; listed?: boolean }[];
  to_review: { spelling: string; count: number }[];
}
const card = "rounded-xl border-2 border-card-border bg-card p-5";
const button = "inline-flex min-h-10 items-center rounded-full border border-card-border px-3 py-1 text-xs lg:min-h-0 font-semibold hover:border-accent disabled:opacity-50";

function ReviewNames({ items, universities }: { items: AdminStats["to_review"]; universities: University[] }) {
  const [merged, merge, merging] = useActionState<FormState, FormData>(mergeUniversity, {});
  const [added, add, adding] = useActionState<FormState, FormData>(addUniversity, {});
  const last = [merged, added].find((s) => s.error || s.ok);
  return (
    <section className={`${card} mt-4`} data-admin-review>
      <h2 className="font-bold">University names to review</h2>
      <p className="mt-1 text-sm text-muted-foreground">What students typed that matched no listed university. Merging or adding also matches anyone who types it later.</p>
      {last?.error && <div className="mt-3"><Banner kind="error">{last.error}</Banner></div>}
      {last?.ok && <div className="mt-3"><Banner kind="ok">{last.message}</Banner></div>}
      {items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground" data-review-empty>Nothing to review. Every account is matched to a listed university.</p> : (
        <ul className="mt-3 divide-y divide-card-border">
          {items.map((r) => (
            <li key={r.spelling} className="grid gap-3 py-3 md:grid-cols-[1fr_1.4fr_1.2fr]" data-review-row={r.spelling}>
              <p className="pt-2 text-sm"><span className="font-semibold">{r.spelling}</span> <span className="text-muted-foreground">· {r.count} {r.count === 1 ? "account" : "accounts"}</span></p>
              <form action={merge} className="flex items-start gap-2" data-merge-form>
                <input type="hidden" name="spelling" value={r.spelling} />
                <div className="flex-1"><UniversityPicker universities={universities} label={`Merge “${r.spelling}” into`} name="targetName" idName="target" allowUnlisted={false} compact /></div>
                <button type="submit" disabled={merging} className={`${button} mt-2`}>Merge</button>
              </form>
              <form action={add} className="flex items-start gap-2" data-add-form>
                <input type="hidden" name="spelling" value={r.spelling} />
                <label className="sr-only" htmlFor={`add-${r.spelling}`}>Name to add for “{r.spelling}”</label>
                <input id={`add-${r.spelling}`} name="name" defaultValue={r.spelling} maxLength={120} required className="w-full flex-1 rounded-lg border-2 border-card-border bg-background px-3 py-2 text-sm outline-none focus:border-accent" />
                <button type="submit" disabled={adding} className={`${button} mt-2 whitespace-nowrap`}>Add as new</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CreateTeacherSection({ universities }: { universities: University[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createTeacher, {});
  const inputClass = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-accent aria-invalid:border-danger";
  return (
    <section className={`${card} mt-4`} data-admin-create-teacher>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Create teacher account</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Teachers cannot register themselves. Enter a separate initial password for this teacher. It is used only to create the Auth account and is never emailed or saved in HeapHop.
          </p>
        </div>
        <span className="rounded-full border border-card-border px-3 py-1 text-xs font-semibold">Admin only</span>
      </div>
      {state.error && <div className="mt-3"><Banner kind="error">{state.error}</Banner></div>}
      {state.ok && <div className="mt-3"><Banner kind="ok">{state.message}</Banner></div>}
      <form action={action} className="mt-4 grid gap-3 md:grid-cols-2" data-create-teacher-form>
        <div>
          <label htmlFor="teacher-full-name" className="mb-1.5 block text-sm font-semibold">Teacher name</label>
          <input id="teacher-full-name" name="fullName" required minLength={2} maxLength={80} autoComplete="name"
            defaultValue={state.values?.fullName ?? ""} aria-invalid={Boolean(state.fields?.fullName)}
            className={inputClass} placeholder="Full name" />
          {state.fields?.fullName && <p className="mt-1 text-xs text-danger">{state.fields.fullName}</p>}
        </div>
        <div>
          <label htmlFor="teacher-email" className="mb-1.5 block text-sm font-semibold">Email address</label>
          <input id="teacher-email" name="email" type="email" required maxLength={254} autoComplete="email" spellCheck={false}
            defaultValue={state.values?.email ?? ""} aria-invalid={Boolean(state.fields?.email)}
            className={inputClass} placeholder="teacher@example.com" />
          {state.fields?.email && <p className="mt-1 text-xs text-danger">{state.fields.email}</p>}
        </div>
        <div className="md:col-span-2">
          <UniversityPicker universities={universities} label="University or college" name="university"
            defaultValue={state.values?.university ?? ""} error={state.fields?.university} maxLength={120} />
        </div>
        <div>
          <label htmlFor="teacher-initial-password" className="mb-1.5 block text-sm font-semibold">Initial password</label>
          <input id="teacher-initial-password" name="initialPassword" type="password" required minLength={10} maxLength={72}
            autoComplete="new-password" className={inputClass} aria-invalid={Boolean(state.fields?.password)} />
          {state.fields?.password && <p className="mt-1 text-xs text-danger">{state.fields.password}</p>}
          <p className="mt-1 text-xs text-muted-foreground">Use a different password for every teacher.</p>
        </div>
        <div>
          <label htmlFor="teacher-confirm-password" className="mb-1.5 block text-sm font-semibold">Confirm initial password</label>
          <input id="teacher-confirm-password" name="confirmInitialPassword" type="password" required minLength={10} maxLength={72}
            autoComplete="new-password" className={inputClass} aria-invalid={Boolean(state.fields?.confirm)} />
          {state.fields?.confirm && <p className="mt-1 text-xs text-danger">{state.fields.confirm}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-wait disabled:opacity-50">
            {pending ? "Creating account…" : "Create teacher account"}
          </button>
          <p className="text-xs text-muted-foreground">Share the initial password separately. At first login the teacher must set a new password and turn on two-factor authentication before using HeapHop. Verify the email against your official staff records first.</p>
        </div>
      </form>
    </section>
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
    <section className={`${card} mt-4 overflow-x-auto`} data-admin-teachers={teachers ? "" : undefined} data-admin-users={!teachers ? "" : undefined}>
      <h2 className="font-bold">{teachers ? "Teachers Accounts" : "Users Accounts"}</h2>
      {state.error && <div className="mt-3"><Banner kind="error">{state.error}</Banner></div>}
      {state.ok && <div className="mt-3"><Banner kind="ok">{state.message}</Banner></div>}
      {delState.error && <div className="mt-3" data-delete-banner><Banner kind="error">{delState.error}</Banner></div>}
      {delState.ok && <div className="mt-3" data-delete-banner><Banner kind="ok">{delState.message}</Banner></div>}
      {mfaState.error && <div className="mt-3" data-mfa-reset-banner><Banner kind="error">{mfaState.error}</Banner></div>}
      {mfaState.ok && <div className="mt-3" data-mfa-reset-banner><Banner kind="ok">{mfaState.message}</Banner></div>}
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No {teachers ? "teacher" : "user"} accounts yet.</p> : (
        <table className="mt-3 w-full text-left text-sm max-md:block">
          <thead className="text-muted-foreground max-md:hidden"><tr><th className="py-2 pr-3">Name</th><th className="pr-3">Email</th><th className="pr-3">University</th><th className="pr-3">Joined</th><th className="pr-3">Status</th><th /></tr></thead>
          <tbody className="max-md:block">
            {rows.map((u) => (
              <tr key={u.id} className="border-t border-card-border max-md:flex max-md:flex-col max-md:gap-1 max-md:py-3" data-user-row={u.email} data-teacher-row={teachers ? u.email : undefined}>
                <td className="py-2 pr-3 font-medium max-md:py-0 max-md:text-base">{u.full_name}{u.role === "admin" && <span className="ml-2 rounded bg-accent/15 px-1.5 text-xs text-accent">admin</span>}</td>
                <td className="pr-3 max-md:break-all max-md:text-muted-foreground">{u.email}</td>
                <td className="pr-3 max-md:text-muted-foreground">{u.university}</td>
                <td className="pr-3 whitespace-nowrap max-md:text-muted-foreground"><span className="md:hidden">Joined </span>{new Date(u.created_at).toLocaleDateString()}</td>
                <td className={`pr-3 ${u.disabled ? "text-danger" : "text-success"}`}>
                  {u.disabled ? "Disabled" : "Active"}
                  {u.reference && <span className="ml-2 font-mono text-xs text-muted-foreground" title="The reference code this account sees for review requests" data-user-reference>{u.reference}</span>}
                </td>
                <td>
                  {u.id !== me && (
                    <div className="flex flex-col items-start gap-2 max-md:mt-1">
                      <form action={action}>
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="disable" value={String(!u.disabled)} />
                        <button type="submit" disabled={pending} className="inline-flex min-h-10 items-center rounded-full border border-card-border px-3 py-1 text-xs font-semibold hover:border-accent lg:min-h-0">
                          {u.disabled ? "Enable" : "Disable"}
                        </button>
                      </form>
                      {teachers && (
                        <details data-mfa-reset-row={u.email}>
                          <summary className="inline-flex min-h-10 cursor-pointer list-none items-center rounded-full border border-card-border px-3 py-1 text-xs font-semibold hover:border-accent lg:min-h-0">Reset 2FA…</summary>
                          <form action={mfaAction} className="mt-2 w-64 max-w-full space-y-2 rounded-xl border-2 border-card-border bg-background/40 p-3">
                            <input type="hidden" name="userId" value={u.id} />
                            <p className="text-xs text-muted-foreground">
                              Use this when <span className="font-semibold break-all">{u.email}</span> has lost their authenticator. They are signed out everywhere and set up a new one at their next sign-in. Check it is really them before you do this.
                            </p>
                            <label className="block text-xs font-semibold">Your own 6-digit code
                              <input name="adminCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="mt-1 w-full rounded-lg border border-card-border bg-background px-2 py-1.5 text-xs min-h-10 lg:min-h-0" />
                            </label>
                            <button type="submit" disabled={mfaPending} className="inline-flex min-h-10 w-full items-center justify-center rounded-full bg-accent px-3 py-1 text-xs font-semibold text-on-accent hover:opacity-90 disabled:opacity-50 lg:min-h-0">Reset two-factor sign-in</button>
                          </form>
                        </details>
                      )}
                      <details className="group" data-delete-row={u.email}>
                        <summary className="inline-flex min-h-10 cursor-pointer list-none items-center rounded-full border border-card-border px-3 py-1 text-xs font-semibold text-danger hover:border-danger focus-visible:outline-2 focus-visible:outline-danger lg:min-h-0">Delete…</summary>
                        <form action={delAction} className="mt-2 w-64 max-w-full space-y-2 rounded-xl border-2 border-danger/40 bg-background/40 p-3">
                          <input type="hidden" name="userId" value={u.id} />
                          {teachers ? (
                            <>
                              <p className="text-xs text-muted-foreground">
                                First, <span className="font-semibold break-all">{u.email}</span>&apos;s classrooms (with their enrolled students), lessons and files move to the teacher you choose. Then this account is permanently deleted. It cannot be undone.
                              </p>
                              {receivers(u.id).length ? (
                                <label className="block text-xs font-semibold">Give everything to
                                  <select name="receiverId" required defaultValue="" className="mt-1 w-full rounded-lg border border-card-border bg-background px-2 py-1.5 text-xs min-h-10 lg:min-h-0" data-receiver-select>
                                    <option value="" disabled>Choose a teacher…</option>
                                    {receivers(u.id).map((r) => <option key={r.id} value={r.id}>{r.full_name} ({r.email})</option>)}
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
                            <p className="text-xs text-muted-foreground">This permanently deletes <span className="font-semibold break-all">{u.email}</span> and everything stored with it. It cannot be undone.</p>
                          )}
                          <label className="block text-xs font-semibold">Retype this email to confirm
                            <input name="confirmEmail" type="email" autoComplete="off" spellCheck={false} placeholder={u.email} className="mt-1 w-full rounded-lg border border-card-border bg-background px-2 py-1.5 text-xs min-h-10 lg:min-h-0" />
                          </label>
                          <button type="submit" disabled={delPending} className="inline-flex min-h-10 w-full items-center justify-center rounded-full bg-danger px-3 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 lg:min-h-0">{teachers ? (receivers(u.id).length ? "Transfer and delete" : "Delete everything") : "Delete account"}</button>
                        </form>
                      </details>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function AdminView({ me, users, teachers, stats, universities, audit, auditOlderHref }: {
  me: string; users: AdminUser[]; teachers: AdminUser[]; stats: AdminStats; universities: University[];
  audit: AuditEntry[]; auditOlderHref: string | null;
}) {
  const peak = Math.max(1, ...stats.signups_by_day.map((d) => d.count));
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <h1 className="text-3xl font-bold tracking-tight">Admin</h1>
        <section className="mt-6 grid grid-cols-3 gap-2 sm:gap-4" data-admin-stats>
          <div className={`${card} max-sm:p-3`}><p className="text-xs text-muted-foreground sm:text-sm">Accounts</p><p className="mt-1 text-2xl font-bold sm:text-3xl" data-stat="users">{stats.users}</p></div>
          <div className={`${card} max-sm:p-3`}><p className="text-xs text-muted-foreground sm:text-sm">Sign-ups, last 7 days</p><p className="mt-1 text-2xl font-bold sm:text-3xl">{stats.last_7_days}</p></div>
          <div className={`${card} max-sm:p-3`}><p className="text-xs text-muted-foreground sm:text-sm">Disabled</p><p className="mt-1 text-2xl font-bold sm:text-3xl">{stats.disabled}</p></div>
        </section>
        <CreateTeacherSection universities={universities} />
        <section className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className={card}>
            <h2 className="font-bold">Sign-ups per day (30 days)</h2>
            <div className="mt-4 flex h-28 items-end gap-1" aria-label="Sign-ups per day">
              {stats.signups_by_day.length === 0 && <p className="text-sm text-muted-foreground">No sign-ups yet.</p>}
              {stats.signups_by_day.map((d) => <div key={d.day} title={`${d.day}: ${d.count}`} className="min-w-2 flex-1 rounded-t bg-accent" style={{ height: `${(d.count / peak) * 100}%` }} />)}
            </div>
          </div>
          <div className={card}>
            <h2 className="font-bold">Users per university</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {stats.by_university.slice(0, 8).map((u) => <li key={u.university} className="flex justify-between gap-3" data-university-count={u.university}><span className="truncate">{u.university}{u.listed === false && <span className="ml-2 text-xs text-muted">not listed</span>}</span><span className="font-semibold">{u.count}</span></li>)}
            </ul>
          </div>
        </section>
        <ReviewNames items={stats.to_review} universities={universities} />
        {/* Teachers are intentionally listed separately from student/user accounts. */}
        <AccountsSection me={me} rows={teachers} teachers />
        <AccountsSection me={me} rows={users} teachers={false} />
        <AuditLog entries={audit} olderHref={auditOlderHref} />
      </main>
    </div>
  );
}
