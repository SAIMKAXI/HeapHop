// What a teacher sees of a class's work on the lessons shared with it.

/** One student's record of one lesson. No record means the lesson was never opened. */
export type LessonProgress = { lesson_id: string; student_id: string; opened_at: string; finished_at: string | null };
type Student = { student_id: string; full_name: string };
/** finished: got to the last checkpoint. opened: started, not there yet. */
export type ProgressState = "finished" | "opened" | "unopened";

export const progressState = (row: LessonProgress | undefined): ProgressState => (row?.finished_at ? "finished" : row ? "opened" : "unopened");

/** The class on one lesson: who finished, who only opened it and who hasn't, each by name. */
export function lessonStandings(lessonId: string, members: Student[], progress: LessonProgress[]): Record<ProgressState, Student[]> {
  const rows = new Map(progress.filter((p) => p.lesson_id === lessonId).map((p) => [p.student_id, p]));
  const out: Record<ProgressState, Student[]> = { finished: [], opened: [], unopened: [] };
  for (const member of [...members].sort((a, b) => a.full_name.localeCompare(b.full_name))) out[progressState(rows.get(member.student_id))].push(member);
  return out;
}

/** How many of the classroom's shared lessons each student finished. */
export function finishedCounts(progress: LessonProgress[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of progress) if (row.finished_at) counts.set(row.student_id, (counts.get(row.student_id) ?? 0) + 1);
  return counts;
}
