// The admin-only audit log: who changed accounts and classrooms, and when.
// Rows come from the admin_audit_log RPC, which refuses non-admins and non-2FA sessions.

export interface AuditEntry {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  target_label: string | null;
  details: Record<string, unknown>;
}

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

export const auditActionLabel = (action: string) => ACTIONS[action] ?? action;

function detailText(entry: AuditEntry): string {
  const d = entry.details ?? {};
  if (entry.action === "classroom.renamed") return `“${String(d.from ?? "")}” → “${String(d.to ?? "")}”`;
  if (entry.action === "account.role_changed") return `${String(d.from ?? "")} → ${String(d.to ?? "")}`;
  if (entry.action === "classroom.code_rotated") return d.expires_at ? `Expires ${new Date(String(d.expires_at)).toLocaleString()}` : "No expiry";
  if (entry.action === "classroom.requests_dropped") return `${String(d.count ?? 0)} pending`;
  if (entry.action === "teacher.content_transferred") return `${String(d.classrooms ?? 0)} classrooms, ${String(d.lessons ?? 0)} lessons`;
  return "";
}

const cell = "py-2 pr-3 align-top";

export function AuditLog({ entries, olderHref }: { entries: AuditEntry[]; olderHref: string | null }) {
  return (
    <section id="audit" className="mt-4 overflow-x-auto rounded-xl border-2 border-card-border bg-card p-5" data-admin-audit>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">Audit log</h2>
        <p className="text-xs text-muted-foreground">Admins only · entries are kept for one year</p>
      </div>
      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground" data-audit-empty>No recorded actions yet.</p>
      ) : (
        <table className="mt-3 w-full text-left text-sm max-md:block">
          <thead className="text-muted-foreground max-md:hidden">
            <tr><th className="py-2 pr-3">When</th><th className="pr-3">Who</th><th className="pr-3">Action</th><th className="pr-3">On</th><th className="pr-3">Details</th></tr>
          </thead>
          <tbody className="max-md:block">
            {entries.map((entry) => (
              <tr key={entry.id} className="border-t border-card-border max-md:flex max-md:flex-col max-md:py-3" data-audit-row={entry.action}>
                <td className={`${cell} whitespace-nowrap text-muted-foreground`}>{new Date(entry.occurred_at).toLocaleString()}</td>
                <td className={cell}>
                  {entry.actor_name ?? (entry.actor_role === "system" ? "System" : "Deleted account")}
                  {entry.actor_role && entry.actor_role !== "system" && <span className="ml-1.5 text-xs text-muted-foreground">({entry.actor_role})</span>}
                </td>
                <td className={`${cell} font-medium`}>{auditActionLabel(entry.action)}</td>
                <td className={`${cell} break-all`}>{entry.target_label ?? "—"}</td>
                <td className={`${cell} text-muted-foreground`}>{detailText(entry)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {olderHref && (
        <a href={olderHref} className="mt-3 inline-flex min-h-10 items-center rounded-full border border-card-border px-4 py-1.5 text-xs font-semibold hover:border-accent" data-audit-older>
          Show older entries
        </a>
      )}
    </section>
  );
}
