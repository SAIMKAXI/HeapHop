// What the Admin page shows. The RPCs and RLS policies independently require an active administrator.
import { serverSupabase } from "../supabase";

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

const NO_STATS: AdminStats = { users: 0, disabled: 0, last_7_days: 0, signups_by_day: [], by_university: [], to_review: [] };
export const AUDIT_PAGE = 100;

/** Accounts, sign-up figures and one page of the audit log (entries before `auditBefore`, if given). */
export async function adminOverview(auditBefore: string | null) {
  const supabase = await serverSupabase();
  const [{ data: profiles }, { data: stats }, { data: audit }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, university, role, disabled, created_at").order("created_at", { ascending: false }).limit(500),
    supabase.rpc("admin_stats"),
    supabase.rpc("admin_audit_log", { p_before: auditBefore, p_limit: AUDIT_PAGE }),
  ]);
  const s = (stats ?? NO_STATS) as AdminStats;
  return {
    accounts: (profiles ?? []) as AdminUser[],
    stats: { ...s, to_review: s.to_review ?? [] },
    audit: (audit ?? []) as AuditEntry[],
  };
}
