import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { referenceFor } from "@/server/reference";
import { adminOverview, AUDIT_PAGE } from "@/server/queries/admin";
import { listUniversities } from "@/server/universities";
import { AdminView } from "./admin-view";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") notFound();
  const query = await searchParams;
  const rawBefore = typeof query.auditBefore === "string" ? query.auditBefore : null;
  const auditBefore = rawBefore && !Number.isNaN(Date.parse(rawBefore)) ? new Date(rawBefore).toISOString() : null;
  const [{ accounts, stats, audit }, universities] = await Promise.all([adminOverview(auditBefore), listUniversities()]);
  const auditOlderHref = audit.length === AUDIT_PAGE
    ? `/admin?auditBefore=${encodeURIComponent(audit[audit.length - 1].occurred_at)}#audit` : null;
  const teacherRows = accounts.filter((row) => row.role === "teacher");
  const userRows = accounts.filter((row) => row.role !== "teacher");
  const [teachers, users] = await Promise.all([
    Promise.resolve(teacherRows),
    Promise.all(userRows.map(async (u) => (u.disabled && u.role === "student" ? { ...u, reference: await referenceFor(u.email) } : u))),
  ]);
  return <AdminView me={viewer.id} users={users} teachers={teachers}
    stats={stats} universities={universities}
    audit={audit} auditOlderHref={auditOlderHref} />;
}
