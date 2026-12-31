import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { adminStats } from "@/server/queries/admin";
import { requireViewer } from "@/server/session";
import { listUniversities } from "@/server/universities";
import { AdminShell } from "@/ui/admin/admin-shell";
import { pageTitle } from "@/ui/styles";
import { CreateTeacherForm } from "./create-teacher-form";

export const metadata = { title: "New teacher" };

export default async function NewTeacherPage() {
  const viewer = await requireViewer("/admin/accounts/new");
  if (viewer.role !== "admin") notFound();
  const [universities, stats] = await Promise.all([listUniversities(), adminStats()]);
  return <AdminShell current="accounts" toReview={stats.to_review.length}>
    <div className="mx-auto max-w-2xl">
      <a href="/admin/accounts" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={14} aria-hidden /> Accounts</a>
      <h1 className={`${pageTitle} mb-6 mt-2`}>New teacher</h1>
      <CreateTeacherForm universities={universities} />
    </div>
  </AdminShell>;
}
