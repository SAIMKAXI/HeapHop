import { resolveLesson, type Lesson } from "./learn";
import { TraceModel } from "./trace";
import type { Trace } from "./types";
import type { TeacherLessonCheckpoint, TeacherLessonPreviewInput, TeacherLessonPreviewReport } from "./teacher-lessons";

export type { TeacherLessonPreviewInput, TeacherLessonPreviewReport } from "./teacher-lessons";

/**
 * Validate a saved teacher draft against a real interpreter trace.
 * This is derived at preview time, so no persisted validation flag can become stale
 * when the program or its checkpoints change.
 */
export function inspectTeacherLessonPreview(
  draft: TeacherLessonPreviewInput,
  trace: Trace,
): TeacherLessonPreviewReport {
  const lesson: Lesson = {
    id: draft.id,
    title: draft.title,
    summary: draft.summary,
    code: draft.code,
    input: draft.program_input,
    checkpoints: draft.checkpoints as TeacherLessonCheckpoint[],
  };
  const resolved = resolveLesson(lesson, new TraceModel(trace));
  const problems = [...resolved.problems];

  if (trace.status === "error") {
    problems.unshift(trace.notice ? "The program stopped with a runtime error: " + trace.notice : "The program stopped with a runtime error.");
  } else if (trace.status === "truncated") {
    problems.unshift(trace.notice ? "The program did not finish: " + trace.notice : "The program did not finish within HeapHop's safety limits.");
  }

  const warnings = draft.checkpoints.length === 0
    ? ["This draft has no guided checkpoints yet. The program can be previewed, but students will not see any guided stops."]
    : [];

  return {
    ready: trace.status === "completed" && problems.length === 0,
    traceStatus: trace.status,
    steps: trace.steps.length,
    totalCheckpoints: draft.checkpoints.length,
    placedCheckpoints: resolved.checkpoints.length,
    problems,
    warnings,
  };
}
