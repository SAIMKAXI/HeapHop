import type { Metadata } from "next";
import { ArrowRight, School } from "lucide-react";
import { notFound } from "next/navigation";
import { adminStats } from "@/server/queries/admin";
import { requireViewer } from "@/server/session";
import { AdminShell } from "@/ui/admin/admin-shell";
import { iconTile, lift, pageTitle, panel } from "@/ui/styles";
import { Insights, numberLabel } from "./insights";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") notFound();
  const stats = await adminStats();
  const toReview = stats.to_review.length;
  const totals = [["Accounts", stats.users, "users"], ["New this week", stats.last_7_days, "new"], ["Disabled", stats.disabled, "disabled"]] as const;
  return <AdminShell current="overview" toReview={toReview}>
    <h1 className={`${pageTitle} mb-6`}>Overview</h1>
    <section className={`${panel} grid grid-cols-3 divide-x divide-card-border`} data-admin-stats aria-label="Account totals">
      {totals.map(([label, value, key]) => <div key={key} className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
        <p className="truncate text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl" data-stat={key}>{numberLabel(value)}</p>
      </div>)}
    </section>
    {toReview > 0 && <a href="/admin/universities" className={`${panel} ${lift} mt-4 flex items-center gap-3 p-4`} data-review-link>
      <span className={iconTile}><School size={20} aria-hidden /></span>
      <span className="min-w-0 flex-1 font-semibold">{toReview} university {toReview === 1 ? "name" : "names"} to review</span>
      <ArrowRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
    </a>}
    <Insights stats={stats} asOfDate={new Date().toISOString().slice(0, 10)} />
  </AdminShell>;
}
