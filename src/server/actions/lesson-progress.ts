"use server";
// A student's own record of a shared lesson. The database checks that the lesson is shared with a
// classroom the student is in, and keeps the first time of each.
import { requireViewer } from "../session";
import { serverSupabase } from "../supabase";
import { isUuid } from "../validate";

/** Records that the lesson was opened, or finished. A failure is only logged: it must not get in the way of the lesson. */
export async function recordLessonProgress(lessonId: string, finished: boolean): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student" || !isUuid(lessonId)) return;
  const { error } = await (await serverSupabase()).rpc("record_lesson_progress", { p_lesson_id: lessonId, p_finished: finished === true });
  if (error) console.warn(`[classroom] lesson-progress: ${error.code ?? "error"}`);
}
