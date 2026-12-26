// What the teacher's Home, Lessons and Files pages show. The lists leave out the programs
// themselves: these pages refresh often and only need what a row shows.
import type { TeacherLessonSummary } from "@/core/teacher-lessons";
import type { TeacherMaterialSummary } from "@/core/teacher-materials";
import type { WaitingStudent } from "@/core/classrooms";
import { serverSupabase } from "../supabase";
import { teacherClassrooms, teacherShares } from "./classrooms";

/** Logs a failed read by its code only and answers whether there was one. */
function failed(what: string, error: { code?: string } | null): boolean {
  if (error) console.warn(`[teacher] ${what}: ${error.code ?? "error"}`);
  return Boolean(error);
}

/** Whether the teacher has a workspace that can be read now. */
async function hasWorkspace(teacherId: string): Promise<boolean> {
  const { data, error } = await (await serverSupabase()).from("teacher_workspaces").select("created_at").eq("teacher_id", teacherId).maybeSingle();
  return !failed("workspace-read", error) && Boolean(data);
}

async function lessonSummaries(limit?: number): Promise<TeacherLessonSummary[] | null> {
  let query = (await serverSupabase()).from("teacher_lessons")
    .select("id, title, summary, topic, checkpoints, updated_at").order("updated_at", { ascending: false });
  if (limit) query = query.limit(limit);
  const { data, error } = await query;
  if (failed("lessons-read", error)) return null;
  return (data ?? []).map(({ checkpoints, ...lesson }) => ({ ...lesson, checkpoints: Array.isArray(checkpoints) ? checkpoints.length : 0 }));
}

/** The Home page: who is waiting to join, the lessons edited last and the classrooms. Null if it can't be read. */
export async function teacherHome(teacherId: string) {
  const [ready, recent, classrooms, shares, requests] = await Promise.all([
    hasWorkspace(teacherId),
    lessonSummaries(3),
    teacherClassrooms(),
    teacherShares(),
    (await serverSupabase()).rpc("teacher_pending_join_requests"),
  ]);
  if (!ready || !recent || !classrooms || failed("requests-read", requests.error)) return null;
  const active = new Set(classrooms.filter((c) => !c.archived_at).map((c) => c.classroom_id));
  const waiting = ((requests.data ?? []) as WaitingStudent[]).filter((r) => active.has(r.classroom_id))
    .sort((a, b) => a.requested_at.localeCompare(b.requested_at));
  return { recent, classrooms, shares, waiting };
}

/** The Lessons page, or null if it can't be read. */
export async function teacherLessonLibrary(teacherId: string) {
  const [ready, lessons, classrooms, shares] = await Promise.all([hasWorkspace(teacherId), lessonSummaries(), teacherClassrooms(), teacherShares()]);
  return ready && lessons ? { lessons, classrooms: classrooms ?? [], shares } : null;
}

/** The Files page, or null if it can't be read. */
export async function teacherFileLibrary(teacherId: string) {
  const [ready, files, classrooms, shares] = await Promise.all([
    hasWorkspace(teacherId),
    (await serverSupabase()).from("teacher_materials")
      .select("id, title, description, file_name, file_extension, size_bytes, topic_slug, created_at").order("created_at", { ascending: false }),
    teacherClassrooms(),
    teacherShares(),
  ]);
  if (!ready || failed("files-read", files.error)) return null;
  return { files: (files.data ?? []) as TeacherMaterialSummary[], classrooms: classrooms ?? [], shares };
}
