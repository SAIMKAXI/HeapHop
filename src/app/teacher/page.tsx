import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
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
    { data: classrooms },
  ] = await Promise.all([
    supabase.from("teacher_workspaces").select("created_at").eq("teacher_id", viewer.id).maybeSingle(),
    supabase.from("teacher_lessons")
      .select("id, title, summary, topic, code, program_input, checkpoints, shared_at, created_at, updated_at")
      .order("updated_at", { ascending: false }),
    supabase.from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, created_at")
      .order("created_at", { ascending: false }),
    supabase.rpc("teacher_classrooms_overview"),
  ]);
  const rooms = (classrooms ?? []) as { archived_at: string | null; pending_count: number }[];

  if (workspaceError || !workspace) {
    if (workspaceError) console.warn(`[teacher] workspace-read: ${workspaceError.code ?? "error"}`);
    notFound();
  }
  if (lessonsError || materialsError) {
    console.warn("[teacher] content-read: " + (lessonsError?.code ?? materialsError?.code ?? "error"));
    notFound();
  }

  const query = await searchParams;
  const { ok, error } = noticeParts(readNotice(query.n));
  const notice = ok === "created" ? "Private lesson draft created."
    : ok === "updated" ? "Lesson draft saved."
    : ok === "deleted" ? "Lesson draft deleted."
    : ok === "uploaded" ? "Material added to your private library."
    : ok === "deletedMaterial" ? "Material deleted."
    : undefined;
  const problem = !error ? undefined
    : error === "deleteRate" ? "You can delete at most 10 files an hour, and that limit is reached. The file was not deleted. Try again later."
    : error === "deleteGone" ? "That file was already deleted."
    : error === "deleteFailed" ? "The file could not be deleted, so it is still in your library. Try again; if it keeps happening, tell the HeapHop team."
    : error === "rate" ? "Too many changes. Try again later."
    : "That workspace change could not be completed.";

  return <><LiveRefresh /><ForgetNotice /><TeacherView
    fullName={viewer.fullName}
    classroomCount={rooms.length}
    pendingCount={rooms.filter((r) => !r.archived_at).reduce((sum, r) => sum + Number(r.pending_count ?? 0), 0)}
    error={problem}
    lessons={(lessons ?? []) as TeacherLessonRecord[]}
    materials={(materials ?? []) as TeacherMaterialRecord[]}
    notice={notice}
  /></>;
}
