import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { referenceFor } from "@/server/reference";
import { serverSupabase } from "@/server/supabase";
import { listUniversities } from "@/server/universities";
import { AdminView, type AdminStats, type AdminUser } from "./admin-view";
import type { AuditEntry } from "./audit-log";

export const metadata: Metadata = { title: "Admin" };

const AUDIT_PAGE = 100;

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") notFound();
  const query = await searchParams;
  const rawBefore = typeof query.auditBefore === "string" ? query.auditBefore : null;
  const auditBefore = rawBefore && !Number.isNaN(Date.parse(rawBefore)) ? new Date(rawBefore).toISOString() : null;
  const supabase = await serverSupabase();
  const [{ data: profiles }, { data: stats }, universities, { data: auditRows }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, university, role, disabled, created_at").order("created_at", { ascending: false }).limit(500),
    supabase.rpc("admin_stats"),
    listUniversities(),
    supabase.rpc("admin_audit_log", { p_before: auditBefore, p_limit: AUDIT_PAGE }),
  ]);
  const audit = (auditRows ?? []) as AuditEntry[];
  const auditOlderHref = audit.length === AUDIT_PAGE
    ? `/admin?auditBefore=${encodeURIComponent(audit[audit.length - 1].occurred_at)}#audit` : null;
  const s = (stats ?? { users: 0, disabled: 0, last_7_days: 0, signups_by_day: [], by_university: [], to_review: [] }) as AdminStats;
  const allRows = (profiles ?? []) as AdminUser[];
  const teacherRows = allRows.filter((row) => row.role === "teacher");
  const userRows = allRows.filter((row) => row.role !== "teacher");
  const [teachers, users] = await Promise.all([
    Promise.resolve(teacherRows),
    Promise.all(userRows.map(async (u) => (u.disabled && u.role === "student" ? { ...u, reference: await referenceFor(u.email) } : u))),
  ]);
  return <AdminView me={viewer.id} users={users} teachers={teachers}
    stats={{ ...s, to_review: s.to_review ?? [] }} universities={universities}
    audit={audit} auditOlderHref={auditOlderHref} />;
}
