"use client";
import { useActionState, useState } from "react";
import { ChevronDown, GraduationCap, Plus, Search, Trash2, Users } from "lucide-react";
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
import { Dialog } from "@/ui/site/dialog";
import { Initials } from "@/ui/site/initials";
import { LocalDate } from "@/ui/site/local-time";
import { Pill } from "@/ui/site/pill";
import { card, field, iconButton, innerBox, pageTitle, panel, primaryButton, secondaryButton, smallButton, tab as tabStyle, tabOff, tabOn, tabRow, validatedField } from "@/ui/styles";
import { cn } from "@/ui/utils";

const rowButton = `${smallButton} min-h-10 disabled:opacity-50 lg:min-h-9`;
const dangerAction = "inline-flex min-h-10 items-center justify-center rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";

function ReviewNames({ items, universities }: { items: AdminStats["to_review"]; universities: University[] }) {
  const [merged, merge, merging] = useActionState<FormState, FormData>(mergeUniversity, {});
  const [added, add, adding] = useActionState<FormState, FormData>(addUniversity, {});
  const last = [merged, added].find((s) => s.error || s.ok);
  return (
    <details className={card} data-admin-review>
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">University names to review</h2>
        <span className={secondaryButton + " gap-2"}>
          {items.length} to review <ChevronDown size={15} aria-hidden="true" />
        </span>
      </summary>
      <div className="mt-4 border-t border-card-border pt-4">
        {last?.error && <div className="mt-3"><Banner kind="error">{last.error}</Banner></div>}
        {last?.ok && <div className="mt-3"><Banner kind="ok">{last.message}</Banner></div>}
        {items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground" data-review-empty>Nothing to review. Every account is matched to a listed university.</p> : (
          <ul className="mt-3 divide-y divide-card-border">
            {items.map((r) => (
              <li key={r.spelling} className="grid gap-3 py-3 lg:grid-cols-[1fr_1.4fr_1.4fr]" data-review-row={r.spelling}>
                <p className="pt-2 text-sm"><span className="font-semibold">{r.spelling}</span> <span className="text-muted-foreground">· {r.count} {r.count === 1 ? "account" : "accounts"}</span></p>
                <form action={merge} className="flex items-center gap-2" data-merge-form>
                  <input type="hidden" name="spelling" value={r.spelling} />
                  <div className="flex-1"><UniversityPicker universities={universities} label={"Merge “" + r.spelling + "” into"} name="targetName" idName="target" allowUnlisted={false} compact /></div>
                  <button type="submit" disabled={merging} className={rowButton}>Merge</button>
                </form>
                <form action={add} className="flex items-center gap-2" data-add-form>
                  <input type="hidden" name="spelling" value={r.spelling} />
                  <label className="sr-only" htmlFor={"add-" + r.spelling}>Name to add for “{r.spelling}”</label>
                  <input id={"add-" + r.spelling} name="name" defaultValue={r.spelling} maxLength={120} required className={field + " min-w-0 flex-1"} />
                  <button type="submit" disabled={adding} className={rowButton + " whitespace-nowrap"}>Add as new</button>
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
    <details className={card} data-admin-create-teacher>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Create teacher account</h2>
        <span className={primaryButton + " gap-2"}>
          <Plus size={16} aria-hidden="true" /> Create teacher
        </span>
      </summary>
      <div className="mt-4 border-t border-card-border pt-4">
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
            <button type="submit" disabled={pending} className={primaryButton + " disabled:cursor-wait disabled:opacity-50"}>
              {pending ? "Creating account…" : "Create teacher account"}
            </button>
            <p className="text-xs text-muted-foreground">Share the initial password separately. At first login the teacher must set a new password and turn on two-factor authentication before using HeapHop. Verify the email against your official staff records first.</p>
          </div>
        </form>
      </div>
    </details>
  );
}

/** The bin in a row, and the box that asks for the email before anything is deleted. */
function DeleteAccountControl({ user, teachers, receivers, action, pending, error }: {
  user: AdminUser;
  teachers: boolean;
  receivers: AdminUser[];
  action: (formData: FormData) => void;
  pending: boolean;
  /** Why the last deletion on this page was refused. */
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const email = <span className="break-all font-semibold text-foreground">{user.email}</span>;
  return (
    <>
      <button type="button" data-delete-row={user.email} title={"Delete " + user.email} aria-label={"Delete account " + user.email}
        aria-haspopup="dialog" onClick={() => { setSent(false); setOpen(true); }} className={cn(iconButton, "border-danger/40 text-danger hover:border-danger hover:text-danger")}>
        <Trash2 size={16} aria-hidden />
      </button>
      {open && (
        <Dialog title="Delete this account?" onClose={() => setOpen(false)} testId="delete-account" description={teachers
          ? <>First, the classrooms (with their enrolled students), lessons and files of {email} move to the teacher you choose. Then the account is permanently deleted. It cannot be undone.</>
          : <>This permanently deletes {email} and everything stored with it. It cannot be undone.</>}>
          <form action={action} onSubmit={() => setSent(true)} data-delete-confirmation={user.email} className="space-y-4">
            {sent && !pending && error && <Banner kind="error">{error}</Banner>}
            <input type="hidden" name="userId" value={user.id} />
            {teachers && (receivers.length ? (
              <label className="block text-sm font-semibold">Give everything to
                <select name="receiverId" required defaultValue="" className={field + " mt-1.5"} data-receiver-select>
                  <option value="" disabled>Choose a teacher…</option>
                  {receivers.map((receiver) => <option key={receiver.id} value={receiver.id}>{receiver.full_name} ({receiver.email})</option>)}
                </select>
              </label>
            ) : (
              <div className="space-y-3" data-no-receiver>
                <p className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger">
                  There is no other active teacher to receive this content. Deleting now permanently deletes ALL of this teacher&apos;s classrooms (their students lose access), lessons and uploaded files, together with the account.
                </p>
                <label className="flex items-start gap-2 text-sm font-semibold">
                  <input type="checkbox" name="deleteEverything" value="yes" required className="mt-1" data-delete-everything />
                  I understand: delete this teacher and everything they created. To keep their content, create or enable another teacher first.
                </label>
              </div>
            ))}
            <label className="block text-sm font-semibold">Retype this email to confirm
              <input name="confirmEmail" type="email" autoComplete="off" spellCheck={false} placeholder={user.email} autoFocus className={field + " mt-1.5"} />
            </label>
            <div className="flex flex-col-reverse gap-2">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>Cancel</button>
              <button type="submit" disabled={pending} className={dangerAction}>
                {teachers ? (receivers.length ? "Transfer and delete" : "Delete everything") : "Delete account"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** Turns an account on at once, and off only after a second look: its owner is signed out immediately. */
function AccountSwitch({ user, action, pending }: { user: AdminUser; action: (formData: FormData) => void; pending: boolean }) {
  const [asking, setAsking] = useState(false);
  const fields = <>
    <input type="hidden" name="userId" value={user.id} />
    <input type="hidden" name="disable" value={String(!user.disabled)} />
  </>;
  return (
    <>
      <form action={action} className="inline-flex">
        {fields}
        <button type={user.disabled ? "submit" : "button"} onClick={user.disabled ? undefined : () => setAsking(true)}
          role="switch" disabled={pending} aria-checked={!user.disabled} aria-label={(user.disabled ? "Enable " : "Disable ") + user.email}
          title={user.disabled ? "Enable account" : "Disable account"}
          className="inline-flex h-10 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-50">
          <span aria-hidden="true" className={"relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors " + (user.disabled ? "bg-card-border" : "bg-accent")}>
            <span className={"block h-5 w-5 rounded-full bg-white shadow transition-transform " + (user.disabled ? "translate-x-0" : "translate-x-5")} />
          </span>
        </button>
      </form>
      {asking && (
        <Dialog title="Disable this account?" onClose={() => setAsking(false)} testId="disable-account"
          description={<><span className="break-all font-semibold text-foreground">{user.email}</span> is signed out at once and can&apos;t sign in until you enable the account again. Nothing is deleted.</>}>
          <form action={action} onSubmit={() => setAsking(false)} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {fields}
            <button type="button" onClick={() => setAsking(false)} className={secondaryButton}>Cancel</button>
            <button type="submit" className={dangerAction} data-confirm-disable>Disable account</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

function ResetTwoFactor({ user, action, pending }: { user: AdminUser; action: (formData: FormData) => void; pending: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={pending} aria-haspopup="dialog" className={rowButton} data-mfa-reset-row={user.email}>Reset 2FA</button>
      {open && (
        <Dialog title="Reset two-factor sign-in?" onClose={() => setOpen(false)} testId="reset-mfa"
          description={<><span className="break-all font-semibold text-foreground">{user.email}</span> will set up a new authenticator app. Check who is asking first.</>}>
          {/* It closes when sent: the answer shows above the list. */}
          <form action={action} onSubmit={() => setOpen(false)} className="space-y-4">
            <input type="hidden" name="userId" value={user.id} />
            <label className="block text-sm font-semibold">Your own 6-digit code
              <input name="adminCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus className={field + " mt-1.5"} />
            </label>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>Cancel</button>
              <button type="submit" className={primaryButton}>Reset 2FA</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

function AccountsSection({ me, rows, teachers }: { me: string; rows: AdminUser[]; teachers: boolean }) {
  const receivers = (id: string) => rows.filter((row) => row.id !== id && row.role === "teacher" && !row.disabled);
  const disableAction = teachers ? setTeacherDisabled : setDisabled;
  const deleteAction = teachers ? deleteTeacher : deleteUser;
  const [state, action, pending] = useActionState<FormState, FormData>(disableAction, {});
  const [delState, delAction, delPending] = useActionState<FormState, FormData>(deleteAction, {});
  const [mfaState, mfaAction, mfaPending] = useActionState<FormState, FormData>(resetTeacherMfa, {});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "disabled">("all");
  const normalizedSearch = search.trim().toLowerCase();
  const filteredRows = rows.filter((row) => {
    const matchesSearch = !normalizedSearch || [row.full_name, row.email, row.university, row.role]
      .some((value) => value.toLowerCase().includes(normalizedSearch));
    const matchesStatus = statusFilter === "all" || (statusFilter === "disabled" ? row.disabled : !row.disabled);
    return matchesSearch && matchesStatus;
  });

  return (
    <section className="mt-4" data-admin-teachers={teachers ? "" : undefined} data-admin-users={!teachers ? "" : undefined}>
      {state.error && <div className="mb-3"><Banner kind="error">{state.error}</Banner></div>}
      {state.ok && <div className="mb-3"><Banner kind="ok">{state.message}</Banner></div>}
      {delState.error && <div className="mb-3" data-delete-banner><Banner kind="error">{delState.error}</Banner></div>}
      {delState.ok && <div className="mb-3" data-delete-banner><Banner kind="ok">{delState.message}</Banner></div>}
      {mfaState.error && <div className="mb-3" data-mfa-reset-banner><Banner kind="error">{mfaState.error}</Banner></div>}
      {mfaState.ok && <div className="mb-3" data-mfa-reset-banner><Banner kind="ok">{mfaState.message}</Banner></div>}

      <div className="mb-3 flex flex-wrap items-center gap-2" role="search" data-account-filters>
        <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-56">
          <label htmlFor="admin-account-search" className="sr-only">{teachers ? "Search teachers" : "Search accounts"}</label>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            id="admin-account-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={teachers ? "Search teachers…" : "Search accounts…"}
            data-account-search
            className={cn(field, "pl-9")}
          />
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Filter by account status">
          {(["all", "active", "disabled"] as const).map((value) => (
            <Pill key={value} on={statusFilter === value} onClick={() => setStatusFilter(value)} data-account-status={value} className="capitalize">{value}</Pill>
          ))}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          {filteredRows.length} of {rows.length}
        </span>
      </div>

          {filteredRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-card-border px-4 py-8 text-center text-sm text-muted-foreground">
              <p>No accounts match.</p>
              <button type="button" onClick={() => { setSearch(""); setStatusFilter("all"); }} className={secondaryButton + " mt-3"}>
                Show all accounts
              </button>
            </div>
          ) : (
            <div className={innerBox + " overflow-hidden"}>
              <div className="overflow-x-auto max-md:overflow-visible">
                <table className="w-full text-left text-sm max-md:block">
                  <thead className="bg-background/70 text-xs text-muted-foreground max-md:hidden">
                    <tr className="border-b border-card-border">
                      <th className="px-3 py-3 font-semibold">Account</th>
                      <th className="px-3 py-3 font-semibold">University</th>
                      <th className="px-3 py-3 font-semibold">Joined</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="max-md:block">
                    {filteredRows.map((u) => (
                      <tr key={u.id}
                        className="border-b border-card-border last:border-0 max-md:flex max-md:flex-col max-md:gap-2 max-md:p-3"
                        data-user-row={u.email}
                        data-teacher-row={teachers ? u.email : undefined}
                      >
                        <td className="min-w-0 px-3 py-3 max-md:block max-md:p-0">
                          <div className="flex min-w-0 items-center gap-3">
                            <Initials name={u.full_name} />
                            <span className="min-w-0">
                              <span data-account-full-name className="block truncate font-semibold">{u.full_name}{u.role === "admin" && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] text-accent">Admin</span>}</span>
                              <span data-account-email className="block break-all text-xs text-muted-foreground">{u.email}</span>
                            </span>
                          </div>
                        </td>
                        <td data-label="University" className="max-w-44 px-3 py-3 text-xs text-muted-foreground max-md:block max-md:max-w-none max-md:p-0 before:mr-1 before:font-semibold before:content-[attr(data-label)] md:before:content-none">
                          <span data-account-university className="block truncate" title={u.university}>{u.university || "—"}</span>
                        </td>
                        <td data-label="Joined" className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground max-md:block max-md:p-0 before:mr-1 before:font-semibold before:content-[attr(data-label)] md:before:content-none">
                          <LocalDate iso={u.created_at} />
                        </td>
                        <td className="px-3 py-3 max-md:block max-md:p-0" data-account-status-cell>
                          <div className="flex min-w-0 items-center gap-2">
                            <span className={"w-14 text-xs font-semibold " + (u.disabled ? "text-danger" : "text-success")}>
                              {u.disabled ? "Disabled" : "Active"}
                            </span>
                            {u.id !== me ? (
                              <AccountSwitch user={u} action={action} pending={pending} />
                            ) : <span className="text-xs text-muted-foreground">This is you</span>}
                          </div>
                          {u.reference && <p className="mt-1 font-mono text-xs text-muted-foreground" title="The reference code this account sees for review requests" data-user-reference>{u.reference}</p>}
                        </td>
                        <td className="px-3 py-3 max-md:block max-md:p-0">
                          <div className="flex items-center justify-end gap-2 max-md:justify-start">
                            {teachers && u.id !== me && (
                              <ResetTwoFactor user={u} action={mfaAction} pending={mfaPending} />
                            )}
                            {u.id !== me && (
                              <DeleteAccountControl user={u} teachers={teachers} receivers={receivers(u.id)} action={delAction} pending={delPending} error={delState.error} />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
    </section>
  );
}

function AccountManagement({ me, users, teachers }: { me: string; users: AdminUser[]; teachers: AdminUser[] }) {
  const [tab, setTab] = useState<"users" | "teachers">("users");
  const showingTeachers = tab === "teachers";
  return (
    <section className={card + " mt-4"} data-admin-accounts>
      <h2 className="text-lg font-bold">Accounts</h2>
        <div className={tabRow + " mt-2"} role="tablist" aria-label="Account type">
          <button type="button" role="tab" id="admin-users-tab" aria-selected={!showingTeachers} aria-controls="admin-account-panel"
            onClick={() => setTab("users")}
            className={cn(tabStyle, showingTeachers ? tabOff : tabOn)}>
            <Users size={15} aria-hidden="true" /> Users <span className="text-xs tabular-nums">{users.length}</span>
          </button>
          <button type="button" role="tab" id="admin-teachers-tab" aria-selected={showingTeachers} aria-controls="admin-account-panel"
            onClick={() => setTab("teachers")}
            className={cn(tabStyle, showingTeachers ? tabOn : tabOff)}>
            <GraduationCap size={15} aria-hidden="true" /> Teachers <span className="text-xs tabular-nums">{teachers.length}</span>
          </button>
        </div>
      <div id="admin-account-panel" role="tabpanel" aria-labelledby={showingTeachers ? "admin-teachers-tab" : "admin-users-tab"}>
        <AccountsSection me={me} rows={showingTeachers ? teachers : users} teachers={showingTeachers} />
      </div>
    </section>
  );
}

type SignupDay = { day: string; count: number };
type RoleCount = { role: string; count: number };

const numberLabel = (value: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(value);
const chartCard = innerBox + " min-w-0 p-4";

function SignupTrendChart({ data, asOfDate }: { data: SignupDay[]; asOfDate: string }) {
  const counts = new Map(data.map((entry) => [entry.day.slice(0, 10), entry.count]));
  const end = new Date(asOfDate + "T00:00:00.000Z");
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() - 29 + index);
    const day = date.toISOString().slice(0, 10);
    return { day, count: counts.get(day) ?? 0 };
  });
  const total = days.reduce((sum, item) => sum + item.count, 0);
  const average = total / 30;
  const peak = Math.max(1, ...days.map((item) => item.count));
  const plotted = days.map((item, index) => ({
    ...item,
    x: 34 + (index / 29) * 646,
    y: 130 - (item.count / peak) * 102,
  }));
  const line = plotted.map((point, index) =>
    (index === 0 ? "M " : "L ") + point.x.toFixed(1) + " " + point.y.toFixed(1)
  ).join(" ");
  const area = line + " L " + plotted[plotted.length - 1].x.toFixed(1) + " 132 L " + plotted[0].x.toFixed(1) + " 132 Z";
  const labels = [0, 7, 14, 21, 29].map((index) => days[index]);

  return (
    <section className={chartCard} data-insight-chart="signups">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Sign-up trend</h3>
        </div>
        <span className="rounded-full border border-card-border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">30 days</span>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-2xl font-bold tabular-nums">{numberLabel(total)}</p>
          <p className="text-[11px] text-muted-foreground">New accounts</p>
        </div>
        <div>
          <p className="text-sm font-semibold tabular-nums">{average.toFixed(1)}</p>
          <p className="text-[11px] text-muted-foreground">Daily average</p>
        </div>
      </div>
      {total === 0 ? (
        <div className="mt-4 flex h-40 items-center justify-center rounded-xl border border-dashed border-card-border text-sm text-muted-foreground">
          No sign-ups in this period.
        </div>
      ) : (
        <div className="mt-3">
          <svg viewBox="0 0 700 150" role="img" aria-label="Daily new account trend for the last 30 days" className="h-40 w-full overflow-visible">
            {[28, 79, 132].map((y) => (
              <line key={y} x1="34" x2="686" y1={y} y2={y} stroke="currentColor" opacity="0.12" strokeDasharray="3 5" />
            ))}
            <path d={area} fill="currentColor" opacity="0.08" className="text-accent" />
            <path d={line} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-accent" />
            {plotted.filter((_, index) => index % 5 === 0 || index === plotted.length - 1).map((point) => (
              <circle key={point.day} cx={point.x} cy={point.y} r="3.5" fill="currentColor" className="text-accent">
                <title>{point.day + ": " + point.count + " sign-ups"}</title>
              </circle>
            ))}
            <text x="27" y="31" textAnchor="end" className="fill-muted-foreground" fontSize="10">{peak}</text>
            <text x="27" y="82" textAnchor="end" className="fill-muted-foreground" fontSize="10">{Math.round(peak / 2)}</text>
            <text x="27" y="135" textAnchor="end" className="fill-muted-foreground" fontSize="10">0</text>
          </svg>
          <div className="ml-8 grid grid-cols-5 text-[10px] text-muted-foreground">
            {labels.map((item) => (
              <span key={item.day} className="tabular-nums">
                {new Date(item.day + "T00:00:00.000Z").toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" })}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function AccountHealthChart({ total, disabled }: { total: number; disabled: number }) {
  const safeTotal = Math.max(0, total);
  const safeDisabled = Math.min(safeTotal, Math.max(0, disabled));
  const active = Math.max(0, safeTotal - safeDisabled);
  const activePercent = safeTotal > 0 ? Math.round((active / safeTotal) * 100) : 0;

  return (
    <section className={chartCard} data-insight-chart="account-health">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">Account health</h3>
        <span className="rounded-full border border-card-border px-3 py-1 text-[11px] font-semibold tabular-nums text-muted-foreground">{activePercent}% active</span>
      </div>
      <div className="mt-7" role="img" aria-label={numberLabel(active) + " active, " + numberLabel(safeDisabled) + " disabled"}>
        <div className="flex h-3 overflow-hidden rounded-full bg-background">
          <span className="h-full rounded-l-full bg-accent" style={{ width: (safeTotal ? (active / safeTotal) * 100 : 0) + "%" }} />
          <span className="h-full bg-muted-foreground/50" style={{ width: (safeTotal ? (safeDisabled / safeTotal) * 100 : 0) + "%" }} />
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-accent" />Active</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{numberLabel(active)}</p>
        </div>
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-muted-foreground/60" />Disabled</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{numberLabel(safeDisabled)}</p>
        </div>
      </div>
      <p className="mt-4 border-t border-card-border pt-3 text-xs tabular-nums text-muted-foreground">{numberLabel(safeTotal)} total</p>
    </section>
  );
}

const ROLE_DISPLAY = [
  { role: "student", label: "Students", color: "bg-accent" },
  { role: "teacher", label: "Teachers", color: "bg-accent/65" },
  { role: "admin", label: "Admins", color: "bg-accent/30" },
];

function AccountMixChart({ roles }: { roles: RoleCount[] }) {
  const counts = new Map(roles.map((item) => [item.role, item.count]));
  const items = ROLE_DISPLAY.map((item) => ({ ...item, count: counts.get(item.role) ?? 0 }));
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <section className={chartCard} data-insight-chart="account-mix">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Account mix</h3>
        </div>
        <span className="text-sm font-semibold tabular-nums">{numberLabel(total)} <span className="text-xs font-normal text-muted-foreground">accounts</span></span>
      </div>
      {total === 0 ? (
        <div className="mt-5 flex h-32 items-center justify-center rounded-xl border border-dashed border-card-border text-sm text-muted-foreground">No account-role data yet.</div>
      ) : (
        <>
          <div className="mt-6 flex h-3 w-full overflow-hidden rounded-full bg-background" role="img" aria-label={items.map((item) => item.label + ": " + item.count).join(", ")}>
            {items.map((item) => item.count > 0 && (
              <span key={item.role} className={item.color + " h-full"} style={{ width: (item.count / total * 100) + "%" }} />
            ))}
          </div>
          <div className="mt-5 space-y-4">
            {items.map((item) => (
              <div key={item.role} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3" data-account-role={item.role}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm">
                    <span className={"h-2.5 w-2.5 shrink-0 rounded-full " + item.color} />
                    <span>{item.label}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background">
                    <div className={item.color + " h-full rounded-full"} style={{ width: (item.count / total * 100) + "%" }} />
                  </div>
                </div>
                <span className="text-sm font-semibold tabular-nums">{numberLabel(item.count)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function UniversityChart({ universities }: { universities: AdminStats["by_university"] }) {
  const top = universities.slice(0, 6);
  const maximum = Math.max(1, ...top.map((item) => item.count));

  return (
    <section className={chartCard} data-insight-chart="universities">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Top universities</h3>
        </div>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Top {top.length}</span>
      </div>
      {top.length === 0 ? (
        <div className="mt-5 flex h-32 items-center justify-center rounded-xl border border-dashed border-card-border text-sm text-muted-foreground">No university data yet.</div>
      ) : (
        <div className="mt-5 space-y-4">
          {top.map((item, index) => (
            <div key={item.university} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_2.25rem] items-center gap-3" data-university-chart-row={item.university} data-university-count={item.university}>
              <span className="truncate text-xs text-muted-foreground" title={item.university}>
                {item.university}
                {item.listed === false && <span className="sr-only"> not listed</span>}
              </span>
              <div className="h-2.5 overflow-hidden rounded-full bg-background">
                <div className={"h-full rounded-full " + (index === 0 ? "bg-accent" : "bg-accent/65")} style={{ width: (item.count / maximum * 100) + "%" }} />
              </div>
              <span className="text-right text-xs font-semibold tabular-nums">{numberLabel(item.count)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function AdminView({ me, users, teachers, stats, universities, asOfDate }: {
  me: string; users: AdminUser[]; teachers: AdminUser[]; stats: AdminStats; universities: University[]; asOfDate: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-10">
        <h1 className={pageTitle}>Administration</h1>

        <section className={panel + " mt-6 overflow-hidden"} data-admin-stats aria-label="Platform account totals">
          <div className="grid grid-cols-3 divide-x divide-card-border">
            <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
              <p className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">Accounts</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl" data-stat="users">{numberLabel(stats.users)}</p>
            </div>
            <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
              <p className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">New this week</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{numberLabel(stats.last_7_days)}</p>
            </div>
            <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
              <p className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">Disabled</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{numberLabel(stats.disabled)}</p>
            </div>
          </div>
        </section>

        <AccountManagement me={me} users={users} teachers={teachers} />

        <section className="mt-4 space-y-4" aria-label="Administration tools">
          <CreateTeacherSection universities={universities} />
          <ReviewNames items={stats.to_review} universities={universities} />
          <AuditLog />
        </section>

        <details className={panel + " mt-4 overflow-hidden"} data-platform-insights>
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <h2 className="text-lg font-bold">Platform insights</h2>
            <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              4 reports <ChevronDown size={16} aria-hidden="true" />
            </span>
          </summary>
          <div className="border-t border-card-border p-3 sm:p-5">
            <div className="grid auto-rows-fr gap-3 lg:grid-cols-2">
              <SignupTrendChart data={stats.signups_by_day} asOfDate={asOfDate} />
              <AccountHealthChart total={stats.users} disabled={stats.disabled} />
              <AccountMixChart roles={stats.by_role} />
              <UniversityChart universities={stats.by_university} />
            </div>
          </div>
        </details>
      </main>
    </div>
  );
}
