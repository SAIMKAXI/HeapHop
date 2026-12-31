import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { adminAccounts, adminStats } from "@/server/queries/admin";
import { referenceFor } from "@/server/reference";
import { requireViewer } from "@/server/session";
import { AdminShell } from "@/ui/admin/admin-shell";
import { pageTitle, primaryButton } from "@/ui/styles";
import { AccountList } from "./account-list";

export const metadata = { title: "Accounts" };

export default async function AdminAccountsPage() {
  const viewer = await requireViewer("/admin/accounts");
  if (viewer.role !== "admin") notFound();
  const [accounts, stats] = await Promise.all([adminAccounts(), adminStats()]);
  const teachers = accounts.filter((row) => row.role === "teacher");
  const users = await Promise.all(accounts.filter((row) => row.role !== "teacher").map(async (u) => (
    u.disabled && u.role === "student" ? { ...u, reference: await referenceFor(u.email) } : u
  )));
  return <AdminShell current="accounts" toReview={stats.to_review.length}>
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className={pageTitle}>Accounts</h1>
      <a href="/admin/accounts/new" className={`${primaryButton} gap-2`} data-new-teacher><Plus size={16} aria-hidden /> New teacher</a>
    </header>
    <AccountList me={viewer.id} users={users} teachers={teachers} />
  </AdminShell>;
}
