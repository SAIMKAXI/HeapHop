"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, RefreshCw, Search, X } from "lucide-react";
import { getAuditLogPage } from "@/server/actions/admin-audit";
import type { AuditEntry } from "@/server/queries/admin";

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
  if (entry.action === "classroom.code_rotated") return d.expires_at ? "Expires " + new Date(String(d.expires_at)).toLocaleString() : "No expiry";
  if (entry.action === "classroom.requests_dropped") return String(d.count ?? 0) + " pending";
  if (entry.action === "teacher.content_transferred") return String(d.classrooms ?? 0) + " classrooms, " + String(d.lessons ?? 0) + " lessons";
  return "";
}

export function AuditLog() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const requestId = useRef(0);

  const loadPage = async (before: string | null, append: boolean, request: number) => {
    setLoading(true);
    setError(null);
    try {
      const result = await getAuditLogPage(before);
      if (requestId.current !== request) return;
      if (result.error) {
        setError(result.error);
        return;
      }
      setEntries((current) => append ? current.concat(result.entries) : result.entries);
      setNextBefore(result.nextBefore);
    } catch {
      if (requestId.current === request) setError("Couldn't load audit logs. Refresh and try again.");
    } finally {
      if (requestId.current === request) setLoading(false);
    }
  };

  const openLogs = () => {
    const request = requestId.current + 1;
    requestId.current = request;
    setEntries([]);
    setNextBefore(null);
    setError(null);
    setSearch("");
    setOpen(true);
    void loadPage(null, false, request);
  };

  const closeLogs = useCallback(() => {
    requestId.current += 1;
    setOpen(false);
    setEntries([]);
    setNextBefore(null);
    setError(null);
    setSearch("");
    setLoading(false);
  }, []);

  const refreshLogs = () => {
    const request = requestId.current + 1;
    requestId.current = request;
    setEntries([]);
    setNextBefore(null);
    void loadPage(null, false, request);
  };

  const loadOlder = () => {
    if (!nextBefore || loading) return;
    void loadPage(nextBefore, true, requestId.current);
  };

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLogs();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeLogs]);

  const filteredEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter((entry) => [
      entry.actor_name, entry.actor_email, entry.actor_role, auditActionLabel(entry.action),
      entry.target_label, detailText(entry),
    ].some((value) => String(value ?? "").toLowerCase().includes(term)));
  }, [entries, search]);

  return (
    <>
      <section className="mt-6 rounded-2xl border border-card-border bg-card p-5 shadow-sm" data-admin-audit>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <History size={21} aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-semibold">Audit logs</h2>
              <p className="mt-1 text-sm text-muted-foreground">Review administrative and platform activity. Entries are kept for one year.</p>
            </div>
          </div>
          <button type="button" onClick={openLogs} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-card-border px-4 py-2 text-sm font-semibold transition hover:border-accent hover:text-accent">
            View logs <span aria-hidden="true">→</span>
          </button>
        </div>
        <p className="mt-4 border-t border-card-border pt-3 text-xs text-muted-foreground">Log records stay in the database and are fetched only when you open this viewer.</p>
      </section>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6" data-audit-dialog-root>
          <button type="button" aria-label="Close audit logs" onClick={closeLogs} className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-sm" />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-dialog-title"
            aria-busy={loading}
            className="relative z-10 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-card-border bg-card shadow-2xl sm:max-h-[calc(100dvh-3rem)]"
          >
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-card-border px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <History size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="audit-dialog-title" className="text-lg font-semibold">Audit logs</h2>
                  <p className="text-xs text-muted-foreground">Newest entries first · Admin only</p>
                </div>
              </div>
              <button type="button" onClick={closeLogs} aria-label="Close audit logs" title="Close" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-card-border text-muted-foreground transition hover:border-accent hover:text-foreground">
                <X size={18} aria-hidden="true" />
              </button>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-card-border px-4 py-3 sm:px-6">
              <label className="relative min-w-0 flex-1 sm:max-w-md">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Filter loaded entries…"
                  aria-label="Filter loaded audit entries"
                  className="min-h-10 w-full rounded-full border border-card-border bg-background py-2 pl-9 pr-4 text-sm outline-none focus:border-accent"
                />
              </label>
              <button type="button" onClick={refreshLogs} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-card-border px-3 text-xs font-semibold hover:border-accent disabled:opacity-50">
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" /> Refresh
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-4 sm:px-6">
              {error && <p role="alert" className="my-4 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{error}</p>}
              {loading && entries.length === 0 && !error && <p className="py-12 text-center text-sm text-muted-foreground">Loading audit logs…</p>}
              {!loading && !error && entries.length === 0 && <p className="py-12 text-center text-sm text-muted-foreground">No recorded actions yet.</p>}
              {entries.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-card text-xs uppercase tracking-wide text-muted-foreground">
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
                          <td className="whitespace-nowrap py-3 pr-4 text-xs text-muted-foreground">{new Date(entry.occurred_at).toLocaleString()}</td>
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
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-card-border px-4 py-3 sm:px-6">
              <p className="text-xs text-muted-foreground">Showing {entries.length} loaded {entries.length === 1 ? "entry" : "entries"}</p>
              {nextBefore && (
                <button type="button" onClick={loadOlder} disabled={loading} className="inline-flex min-h-10 items-center justify-center rounded-full border border-card-border px-4 py-2 text-xs font-semibold hover:border-accent disabled:opacity-50">
                  {loading ? "Loading…" : "Load older entries"}
                </button>
              )}
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
