import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { referenceFor } from "@/server/reference";
import { adminOverview } from "@/server/queries/admin";
import { listUniversities } from "@/server/universities";
import { AdminView } from "./admin-view";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const viewer = await requireViewer("/admin");
  if (viewer.role !== "admin") notFound();
  const [{ accounts, stats }, universities] = await Promise.all([adminOverview(), listUniversities()]);
  const teachers = accounts.filter((row) => row.role === "teacher");
  const userRows = accounts.filter((row) => row.role !== "teacher");
  const users = await Promise.all(userRows.map(async (u) => (
    u.disabled && u.role === "student" ? { ...u, reference: await referenceFor(u.email) } : u
  )));
  const asOfDate = new Date().toISOString().slice(0, 10);
  return <AdminView me={viewer.id} users={users} teachers={teachers} stats={stats} universities={universities} asOfDate={asOfDate} />;
}
