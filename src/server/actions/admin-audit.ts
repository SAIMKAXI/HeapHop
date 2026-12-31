"use server";
// Read-only audit history endpoint. It is deliberately separate from account-management actions
// and is invoked only after the administrator opens the Audit Logs viewer.
import { requireViewer } from "../session";
import { serverSupabase } from "../supabase";
import { AUDIT_PAGE, type AuditEntry } from "../queries/admin";

type AuditLogPageResult = { entries: AuditEntry[]; nextBefore: string | null; error?: string };

/** Fetch one bounded page of audit history for an authenticated administrator. */
export async function getAuditLogPage(before: string | null): Promise<AuditLogPageResult> {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") return { entries: [], nextBefore: null, error: "Not allowed." };

  if (before !== null) {
    if (typeof before !== "string" || !/^[\d:.TZ+-]{10,40}$/.test(before) || Number.isNaN(Date.parse(before))) {
      return { entries: [], nextBefore: null, error: "Invalid audit log cursor. Refresh the log viewer and try again." };
    }
  }

  const { data, error } = await (await serverSupabase()).rpc("admin_audit_log", {
    // As the database wrote it: a JavaScript date would drop the microseconds and skip entries.
    p_before: before,
    p_limit: AUDIT_PAGE,
  });
  if (error) {
    console.warn("[admin] audit-log: " + (error.code ?? "query-failed"));
    return { entries: [], nextBefore: null, error: "Couldn't load audit logs. Refresh and try again." };
  }

  const entries = (data ?? []) as AuditEntry[];
  const last = entries[entries.length - 1];
  return {
    entries,
    nextBefore: entries.length === AUDIT_PAGE ? last?.occurred_at ?? null : null,
  };
}
