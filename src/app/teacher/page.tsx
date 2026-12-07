import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { TeacherView } from "./teacher-view";

export const dynamic = "force-dynamic";

export default async function TeacherPage() {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();

  // RLS limits this read to the active teacher's own workspace; no privileged client is used.
  const supabase = await serverSupabase();
  const { data: workspace, error } = await supabase
    .from("teacher_workspaces")
    .select("created_at")
    .eq("teacher_id", viewer.id)
    .maybeSingle();

  if (error || !workspace) {
    if (error) console.warn(`[teacher] workspace-read: ${error.code ?? "error"}`);
    notFound();
  }

  return <TeacherView fullName={viewer.fullName} workspaceCreatedAt={workspace.created_at} />;
}
