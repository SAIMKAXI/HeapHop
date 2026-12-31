import { notFound } from "next/navigation";
import { getAuditLogPage } from "@/server/actions/admin-audit";
import { adminStats } from "@/server/queries/admin";
import { requireViewer } from "@/server/session";
import { AdminShell } from "@/ui/admin/admin-shell";
import { pageTitle } from "@/ui/styles";
import { AuditLog } from "./audit-log";

export const metadata = { title: "Audit log" };

export default async function AdminAuditPage() {
  const viewer = await requireViewer("/admin/audit");
  if (viewer.role !== "admin") notFound();
  const [first, stats] = await Promise.all([getAuditLogPage(null), adminStats()]);
  return <AdminShell current="audit" toReview={stats.to_review.length}>
    <h1 className={`${pageTitle} mb-6`}>Audit log</h1>
    <AuditLog first={first} />
  </AdminShell>;
}
