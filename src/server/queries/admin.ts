// What the Admin page shows. Audit rows are intentionally fetched separately, on demand.
// The RPCs and RLS policies independently require an active administrator.
import { serverSupabase } from "../supabase";

export interface AdminUser {
  id: string; full_name: string; email: string; university: string;
  role: string; disabled: boolean; created_at: string; reference?: string | null;
}
export interface AdminStats {
  users: number; disabled: number; last_7_days: number;
  signups_by_day: { day: string; count: number }[];
  by_university: { university: string; count: number; listed?: boolean }[];
  by_role: { role: string; count: number }[];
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

const NO_STATS: AdminStats = { users: 0, disabled: 0, last_7_days: 0, signups_by_day: [], by_university: [], by_role: [], to_review: [] };
export const AUDIT_PAGE = 100;

/** Accounts and sign-up figures only. Audit history is deliberately excluded from page load. */
export async function adminOverview() {
  const supabase = await serverSupabase();
  const [{ data: profiles }, { data: stats }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, university, role, disabled, created_at").order("created_at", { ascending: false }).limit(500),
    supabase.rpc("admin_stats"),
  ]);
  const s = (stats ?? NO_STATS) as AdminStats;
  return {
    accounts: (profiles ?? []) as AdminUser[],
    stats: { ...s, to_review: s.to_review ?? [], by_role: s.by_role ?? [] },
  };
}
