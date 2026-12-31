"use client";
// What was done to accounts and classrooms, newest first, a page at a time.
import { useState, useTransition } from "react";
import { RefreshCw, Search } from "lucide-react";
import { formatDateTime } from "@/core/local-time";
import { getAuditLogPage } from "@/server/actions/admin-audit";
import type { AuditEntry } from "@/server/queries/admin";
import { Banner } from "@/ui/auth/form-bits";
import { LocalDateTime } from "@/ui/site/local-time";
import { card, field, secondaryButton } from "@/ui/styles";
import { cn } from "@/ui/utils";

const ACTIONS: Record<string, string> = {
  "teacher.created": "Created teacher account",
  "teacher.initial_password_changed": "Replaced initial password",
  "teacher.content_transferred": "Transferred teacher content",
  "teacher.deleted": "Deleted teacher account",
  "account.disabled": "Disabled account",
  "account.enabled": "Enabled account",
  "account.role_changed": "Changed account role",
  "account.deleted": "Account deleted",
  "classroom.created": "Created classroom",
  "classroom.renamed": "Renamed classroom",
  "classroom.code_rotated": "Changed join code",
  "classroom.archived": "Archived classroom",
  "classroom.restored": "Restored classroom",
  "classroom.transferred": "Classroom moved to another teacher",
  "classroom.deleted": "Classroom deleted",
  "classroom.join_requested": "Requested to join",
  "classroom.join_approved": "Approved join request",
  "classroom.join_rejected": "Rejected join request",
  "classroom.join_cancelled": "Cancelled join request",
  "classroom.requests_dropped": "Dropped pending requests",
  "classroom.member_added": "Student enrolled",
  "classroom.member_removed": "Removed student",
  "classroom.member_left": "Student left",
  "lesson.created": "Created lesson",
  "lesson.deleted": "Deleted lesson",
  "lesson.shared": "Shared lesson with classroom",
  "lesson.unshared": "Stopped sharing lesson",
  "material.uploaded": "Uploaded file",
  "material.deleted": "Deleted file",
  "material.shared": "Shared file with classroom",
  "material.unshared": "Stopped sharing file",
};

const auditActionLabel = (action: string) => ACTIONS[action] ?? action;

function detailText(entry: AuditEntry): string {
  const d = entry.details ?? {};
  if (entry.action === "classroom.renamed") return "“" + String(d.from ?? "") + "” → “" + String(d.to ?? "") + "”";
  if (entry.action === "account.role_changed") return String(d.from ?? "") + " → " + String(d.to ?? "");
  if (entry.action === "classroom.code_rotated") return d.expires_at ? "Expires " + formatDateTime(String(d.expires_at)) : "No expiry";
  if (entry.action === "classroom.requests_dropped") return String(d.count ?? 0) + " pending";
  if (entry.action === "teacher.content_transferred") return String(d.classrooms ?? 0) + " classrooms, " + String(d.lessons ?? 0) + " lessons";
  return "";
}

export function AuditLog({ first }: { first: Awaited<ReturnType<typeof getAuditLogPage>> }) {
  const [log, setLog] = useState(first);
  const [search, setSearch] = useState("");
  const [loading, load] = useTransition();
  const { entries, nextBefore, error } = log;

  /** The newest page again, or with `before` the entries older than those shown. */
  const fetchPage = (before: string | null) => load(async () => {
    const page = await getAuditLogPage(before).catch(() => ({ entries: [], nextBefore: null, error: "Couldn't load the audit log. Try again." }));
    // A failed load keeps what is already on the page.
    setLog((now) => page.error ? { ...now, error: page.error } : { ...page, entries: before ? [...now.entries, ...page.entries] : page.entries });
  });

  const term = search.trim().toLowerCase();
  const filteredEntries = entries.filter((entry) => [
    entry.actor_name, entry.actor_email, entry.actor_role, auditActionLabel(entry.action), entry.target_label, detailText(entry),
  ].some((value) => String(value ?? "").toLowerCase().includes(term)));

  return (
    <section className={card} data-admin-audit aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-56">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search loaded entries"
            aria-label="Search loaded entries" className={cn(field, "pl-9")} />
        </div>
        <button type="button" onClick={() => fetchPage(null)} disabled={loading} className={`${secondaryButton} gap-2 disabled:opacity-50`}>
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden /> Refresh
        </button>
      </div>
      {error && <div className="mt-4"><Banner kind="error">{error}</Banner></div>}
      {entries.length === 0 ? !error && <p className="py-8 text-center text-sm text-muted-foreground">No recorded actions yet.</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-card-border">
                <th className="py-3 pr-4 font-semibold">When</th>
                <th className="pr-4 font-semibold">Who</th>
                <th className="pr-4 font-semibold">Action</th>
                <th className="pr-4 font-semibold">On</th>
                <th className="pr-2 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.map((entry) => (
                <tr key={entry.id} className="border-b border-card-border last:border-0" data-audit-row={entry.action}>
                  <td className="whitespace-nowrap py-3 pr-4 text-xs text-muted-foreground"><LocalDateTime iso={entry.occurred_at} /></td>
                  <td className="max-w-48 break-all py-3 pr-4">
                    {entry.actor_name ?? (entry.actor_role === "system" ? "System" : entry.actor_email ?? "Deleted account")}
                    {entry.actor_role && entry.actor_role !== "system" && <span className="ml-1.5 text-xs text-muted-foreground">({entry.actor_role})</span>}
                  </td>
                  <td className="py-3 pr-4 font-medium">{auditActionLabel(entry.action)}</td>
                  <td className="max-w-56 break-all py-3 pr-4 text-muted-foreground">{entry.target_label ?? "—"}</td>
                  <td className="py-3 pr-2 text-muted-foreground">{detailText(entry) || "—"}</td>
                </tr>
              ))}
              {filteredEntries.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No loaded entries match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{entries.length} {entries.length === 1 ? "entry" : "entries"} loaded</p>
        {nextBefore && <button type="button" onClick={() => fetchPage(nextBefore)} disabled={loading} className={`${secondaryButton} disabled:opacity-50`}>
          {loading ? "Loading…" : "Load older entries"}
        </button>}
      </div>
    </section>
  );
}
