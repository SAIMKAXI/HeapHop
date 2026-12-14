import { LiveRefresh } from "@/app/_parts/live-refresh";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import type { TeacherLessonRecord } from "@/core/teacher-lessons";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";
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
  const [
    { data: workspace, error: workspaceError },
    { data: lessons, error: lessonsError },
    { data: materials, error: materialsError },
  ] = await Promise.all([
    supabase.from("teacher_workspaces").select("created_at").eq("teacher_id", viewer.id).maybeSingle(),
    supabase.from("teacher_lessons")
      .select("id, title, summary, topic, code, program_input, checkpoints, shared_at, created_at, updated_at")
      .order("updated_at", { ascending: false }),
    supabase.from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, created_at")
      .order("created_at", { ascending: false }),
  ]);

  if (workspaceError || !workspace) {
    if (workspaceError) console.warn(`[teacher] workspace-read: ${workspaceError.code ?? "error"}`);
    notFound();
  }
  if (lessonsError || materialsError) {
    console.warn("[teacher] content-read: " + (lessonsError?.code ?? materialsError?.code ?? "error"));
    notFound();
  }

  const query = await searchParams;
  const notice = query.created === "1" ? "Private lesson draft created."
    : query.updated === "1" ? "Lesson draft saved."
    : query.deleted === "1" ? "Lesson draft deleted."
    : query.uploaded === "1" ? "Material added to your private library."
    : query.deletedMaterial === "1" ? "Material deleted."
    : query.error ? "That workspace change could not be completed."
    : undefined;

  return <><LiveRefresh /><TeacherView
    fullName={viewer.fullName}
    workspaceCreatedAt={workspace.created_at}
    lessons={(lessons ?? []) as TeacherLessonRecord[]}
    materials={(materials ?? []) as TeacherMaterialRecord[]}
    notice={notice}
  /></>;
}
