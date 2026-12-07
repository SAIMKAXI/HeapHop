import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import type { TeacherLessonRecord } from "@/core/teacher-lessons";
import { TeacherView } from "./teacher-view";

export const dynamic = "force-dynamic";

export default async function TeacherPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();

  const supabase = await serverSupabase();
  const [{ data: workspace, error: workspaceError }, { data: lessons, error: lessonsError }] = await Promise.all([
    supabase.from("teacher_workspaces").select("created_at").eq("teacher_id", viewer.id).maybeSingle(),
    supabase.from("teacher_lessons")
      .select("id, title, summary, topic, code, program_input, checkpoints, shared_at, created_at, updated_at")
      .order("updated_at", { ascending: false }),
  ]);

  if (workspaceError || !workspace) {
    if (workspaceError) console.warn(`[teacher] workspace-read: ${workspaceError.code ?? "error"}`);
    notFound();
  }
  if (lessonsError) {
    console.warn(`[teacher] lessons-read: ${lessonsError.code ?? "error"}`);
    notFound();
  }

  const query = await searchParams;
  const notice = query.created === "1" ? "Private lesson draft created."
    : query.updated === "1" ? "Lesson draft saved."
    : query.deleted === "1" ? "Lesson draft deleted."
    : query.error === "1" ? "That lesson could not be changed. It may no longer exist."
    : undefined;

  return <TeacherView
    fullName={viewer.fullName}
    workspaceCreatedAt={workspace.created_at}
    lessons={(lessons ?? []) as TeacherLessonRecord[]}
    notice={notice}
  />;
}
