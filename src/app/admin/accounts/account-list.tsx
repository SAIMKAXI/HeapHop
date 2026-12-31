"use client";
// Every account, students and teachers apart, with a search and a status filter.
import { useActionState, useState } from "react";
import { GraduationCap, Search, Users } from "lucide-react";
import type { FormState } from "@/server/actions/auth";
import { deleteTeacher, deleteUser, resetTeacherMfa, setDisabled, setTeacherDisabled } from "@/server/actions/admin";
import type { AdminUser } from "@/server/queries/admin";
import { Banner } from "@/ui/auth/form-bits";
import { Initials } from "@/ui/site/initials";
import { LocalDate } from "@/ui/site/local-time";
import { Pill } from "@/ui/site/pill";
import { card, field, innerBox, secondaryButton, tab as tabStyle, tabOff, tabOn, tabRow } from "@/ui/styles";
import { cn } from "@/ui/utils";
import { AccountSwitch, DeleteAccountControl, ResetTwoFactor } from "./account-dialogs";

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

export function AccountList({ me, users, teachers }: { me: string; users: AdminUser[]; teachers: AdminUser[] }) {
  const [tab, setTab] = useState<"users" | "teachers">("users");
  const showingTeachers = tab === "teachers";
  return (
    <section className={card} data-admin-accounts>
        <div className={tabRow} role="tablist" aria-label="Account type">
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
