// What the teacher's Workspace page shows.
import type { TeacherLessonRecord } from "@/core/teacher-lessons";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";
import { serverSupabase } from "../supabase";
import { teacherClassrooms } from "./classrooms";

/** The teacher's lessons, files and classroom counts, or null if there is no workspace or it can't be read. */
export async function teacherWorkspace(teacherId: string) {
  const supabase = await serverSupabase();
  const [workspace, lessons, materials, classrooms] = await Promise.all([
    supabase.from("teacher_workspaces").select("created_at").eq("teacher_id", teacherId).maybeSingle(),
    supabase.from("teacher_lessons")
      .select("id, title, summary, topic, code, program_input, checkpoints, shared_at, created_at, updated_at")
      .order("updated_at", { ascending: false }),
    supabase.from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, created_at")
      .order("created_at", { ascending: false }),
    teacherClassrooms(),
  ]);
  if (workspace.error || !workspace.data) {
    if (workspace.error) console.warn(`[teacher] workspace-read: ${workspace.error.code ?? "error"}`);
    return null;
  }
  if (lessons.error || materials.error) {
    console.warn("[teacher] content-read: " + (lessons.error?.code ?? materials.error?.code ?? "error"));
    return null;
  }
  const rooms = classrooms ?? [];
  return {
    lessons: (lessons.data ?? []) as TeacherLessonRecord[],
    materials: (materials.data ?? []) as TeacherMaterialRecord[],
    classroomCount: rooms.length,
    pendingCount: rooms.filter((r) => !r.archived_at).reduce((sum, r) => sum + Number(r.pending_count ?? 0), 0),
  };
}
