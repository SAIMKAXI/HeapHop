import { notFound } from "next/navigation";
import { adminStats } from "@/server/queries/admin";
import { requireViewer } from "@/server/session";
import { listUniversities } from "@/server/universities";
import { AdminShell } from "@/ui/admin/admin-shell";
import { pageTitle } from "@/ui/styles";
import { ReviewNames } from "./review-names";

export const metadata = { title: "Universities" };

export default async function AdminUniversitiesPage() {
  const viewer = await requireViewer("/admin/universities");
  if (viewer.role !== "admin") notFound();
  const [stats, universities] = await Promise.all([adminStats(), listUniversities()]);
  return <AdminShell current="universities" toReview={stats.to_review.length}>
    <header className="mb-6">
      <h1 className={pageTitle}>Universities</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Names people typed at sign-up that match no listed university. Merge each into a listed one, or add it as new.</p>
    </header>
    <ReviewNames items={stats.to_review} universities={universities} />
  </AdminShell>;
}
