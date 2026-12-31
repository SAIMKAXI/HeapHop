// Reads behind the classroom pages. The RPCs and RLS policies return only what the caller may see:
// a teacher's own classrooms, or the classrooms a student belongs to and what is shared there.
import { cache } from "react";
import type {
  ClassroomMember, ClassroomRequest, ClassroomSummary, PendingRequest, RejectedRequest, StudentClassroom, StudentLesson, StudentMaterial,
} from "@/core/classrooms";
import { progressState, type LessonProgress } from "@/core/lesson-progress";
import { serverSupabase } from "../supabase";

/** The teacher's classrooms with their student and request counts, or null if they can't be read. Read once per page. */
export const teacherClassrooms = cache(async function teacherClassrooms(): Promise<ClassroomSummary[] | null> {
  const { data, error } = await (await serverSupabase()).rpc("teacher_classrooms_overview");
  return error ? null : (data ?? []) as ClassroomSummary[];
});

/** Which of the teacher's classrooms each lesson and file is shared with: item id -> classroom ids. */
export async function teacherShares(): Promise<Map<string, Set<string>>> {
  const supabase = await serverSupabase();
  const [lessons, materials] = await Promise.all([
    supabase.from("teacher_classroom_lesson_shares").select("classroom_id, lesson_id"),
    supabase.from("teacher_classroom_material_shares").select("classroom_id, material_id"),
  ]);
  const shares = new Map<string, Set<string>>();
  const add = (item: string, classroom: string) => shares.set(item, (shares.get(item) ?? new Set()).add(classroom));
  for (const row of lessons.data ?? []) add(row.lesson_id, row.classroom_id);
  for (const row of materials.data ?? []) add(row.material_id, row.classroom_id);
  return shares;
}

/** The names of the classrooms a lesson or file is shared with. */
export async function sharedWith(itemId: string): Promise<string[]> {
  const [classrooms, shares] = await Promise.all([teacherClassrooms(), teacherShares()]);
  return (classrooms ?? []).filter((c) => shares.get(itemId)?.has(c.classroom_id)).map((c) => c.name);
}

/** One of the teacher's classrooms with its roster, requests and what can be shared, or null. */
export async function teacherClassroom(id: string) {
  const supabase = await serverSupabase();
  const [classrooms, rosters, requests, lessons, materials, lessonShares, materialShares, progress] = await Promise.all([
    teacherClassrooms(),
    supabase.rpc("teacher_classroom_rosters"),
    supabase.rpc("teacher_pending_join_requests"),
    supabase.from("teacher_lessons").select("id, title").order("updated_at", { ascending: false }),
    supabase.from("teacher_materials").select("id, title, file_name, size_bytes").order("created_at", { ascending: false }),
    supabase.from("teacher_classroom_lesson_shares").select("lesson_id").eq("classroom_id", id),
    supabase.from("teacher_classroom_material_shares").select("material_id").eq("classroom_id", id),
    supabase.rpc("classroom_lesson_progress", { p_classroom_id: id }),
  ]);
  const classroom = classrooms?.find((c) => c.classroom_id === id);
  if (!classroom || rosters.error || requests.error) return null;
  // Only extra detail: the page still works without it.
  if (progress.error) console.warn("[classroom] lesson-progress: " + (progress.error.code ?? "error"));
  const sharedLessons = new Set((lessonShares.data ?? []).map((row) => row.lesson_id as string));
  const sharedMaterials = new Set((materialShares.data ?? []).map((row) => row.material_id as string));
  const here = (row: { classroom_id: string }) => row.classroom_id === id;
  return {
    classroom,
    members: (rosters.data ?? []).filter(here) as ClassroomMember[],
    requests: (requests.data ?? []).filter(here) as ClassroomRequest[],
    lessons: (lessons.data ?? []).map((l) => ({ id: l.id, title: l.title, shared: sharedLessons.has(l.id) })),
    materials: (materials.data ?? []).map((m) => ({ ...m, shared: sharedMaterials.has(m.id) })),
    /** What each student has opened and finished here, or null if it can't be read. */
    progress: progress.error ? null : (progress.data ?? []) as LessonProgress[],
  };
}

type ClassroomRow = { classroom_id: string; classroom_name: string; teacher_id: string; teacher_name: string; teacher_university: string; archived_at: string | null };

/** The student's classrooms, their pending and rejected requests and everything shared with them, or null if it can't be read. */
export async function studentClassrooms(): Promise<{
  classrooms: StudentClassroom[]; pending: PendingRequest[]; rejected: RejectedRequest[]; lessons: StudentLesson[]; materials: StudentMaterial[];
} | null> {
  const supabase = await serverSupabase();
  const [classroomResult, pendingResult, rejectedResult] = await Promise.all([
    supabase.rpc("student_teacher_classrooms"),
    supabase.rpc("student_pending_join_requests"),
    supabase.rpc("student_rejected_join_requests"),
  ]);
  if (classroomResult.error || pendingResult.error) return null;
  // Only a notice: the page still works without it.
  if (rejectedResult.error) console.warn("[classroom] rejected-requests: " + (rejectedResult.error.code ?? "error"));
  const rejected = (rejectedResult.data ?? []) as RejectedRequest[];
  const pending = (pendingResult.data ?? []) as PendingRequest[];
  const classrooms = ((classroomResult.data ?? []) as ClassroomRow[]).map((row) => ({
    id: row.classroom_id, name: row.classroom_name, teacherName: row.teacher_name,
    teacherUniversity: row.teacher_university, archived: Boolean(row.archived_at),
  }));
  if (!classrooms.length) return { classrooms, pending, rejected, lessons: [], materials: [] };

  // RLS returns only items shared with classrooms this student belongs to, and only those share rows.
  const [lessonRows, materialRows, lessonShares, materialShares, progressRows] = await Promise.all([
    supabase.from("teacher_lessons").select("id, title, summary").not("shared_at", "is", null),
    supabase.from("teacher_materials").select("id, title, description, file_name, size_bytes").not("shared_at", "is", null),
    supabase.from("teacher_classroom_lesson_shares").select("classroom_id, lesson_id, shared_at").order("shared_at", { ascending: false }),
    supabase.from("teacher_classroom_material_shares").select("classroom_id, material_id, shared_at").order("shared_at", { ascending: false }),
    supabase.from("lesson_progress").select("lesson_id, opened_at, finished_at"),
  ]);
  if (lessonRows.error || materialRows.error || lessonShares.error || materialShares.error) return null;
  const lessonById = new Map((lessonRows.data ?? []).map((row) => [row.id as string, row]));
  const materialById = new Map((materialRows.data ?? []).map((row) => [row.id as string, row]));
  // Only a mark beside the lesson: the page still works without it.
  if (progressRows.error) console.warn("[classroom] own-progress: " + (progressRows.error.code ?? "error"));
  const progressOf = new Map((progressRows.data ?? []).map((row) => [row.lesson_id as string, row as LessonProgress]));
  return {
    classrooms,
    pending,
    rejected,
    lessons: (lessonShares.data ?? []).flatMap((share) => {
      const lesson = lessonById.get(share.lesson_id as string);
      return lesson ? [{ classroomId: share.classroom_id as string, id: lesson.id, title: lesson.title, summary: lesson.summary ?? "", progress: progressState(progressOf.get(lesson.id)) }] : [];
    }),
    materials: (materialShares.data ?? []).flatMap((share) => {
      const material = materialById.get(share.material_id as string);
      return material ? [{ classroomId: share.classroom_id as string, id: material.id, title: material.title,
        description: material.description ?? "", fileName: material.file_name, sizeBytes: material.size_bytes }] : [];
    }),
  };
}

/** The active classrooms and their waiting requests, for the teacher's menu. */
export async function navClassrooms() {
  return (await teacherClassrooms() ?? []).filter((c) => !c.archived_at)
    .map((c) => ({ id: c.classroom_id, name: c.name, pending: Number(c.pending_count ?? 0) }));
}
