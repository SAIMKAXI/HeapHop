// Reads of teacher-written lessons. The database's RLS policies decide which rows the visitor may see.
import type { TeacherLessonRecord } from "@/core/teacher-lessons";
import { serverSupabase } from "../supabase";

/** A teacher's own lesson, for editing or previewing. */
export async function teacherLesson(id: string): Promise<TeacherLessonRecord | null> {
  const { data, error } = await (await serverSupabase()).from("teacher_lessons")
    .select("id, title, summary, topic, code, program_input, checkpoints, shared_at, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) console.warn(`[teacher] lesson-read: ${error.code ?? "error"}`);
  return error ? null : data as TeacherLessonRecord | null;
}

/** A lesson shared with one of the student's classrooms. */
export async function sharedLesson(id: string) {
  const { data, error } = await (await serverSupabase()).from("teacher_lessons")
    .select("id, title, summary, code, program_input, checkpoints, shared_at")
    .eq("id", id).not("shared_at", "is", null).maybeSingle();
  return error ? null : data;
}
