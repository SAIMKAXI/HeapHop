// Runs a saved lesson the way a student's browser will, before it is shared.
import { lessonToCheck } from "@/server/actions/teacher-lessons";

let last: Promise<unknown> = Promise.resolve();

/** What would go wrong for students, in words; empty when the lesson works. */
export function lessonProblems(lessonId: string): Promise<string[]> {
  // One at a time: the shared Worker drops a run when another starts.
  const next = last.then(() => check(lessonId));
  last = next.catch(() => {});
  return next;
}

async function check(lessonId: string): Promise<string[]> {
  const lesson = await lessonToCheck(lessonId);
  if (!lesson) return []; // gone: sharing it says so
  const [{ runProgram }, { inspectTeacherLessonPreview }] = await Promise.all([import("@/runtime"), import("@/core/teacher-lesson-preview")]);
  const result = await runProgram(lesson.code, { input: lesson.program_input });
  return result.ok ? inspectTeacherLessonPreview(lesson, result.trace).problems : ["The program does not run: " + result.error.message];
}
