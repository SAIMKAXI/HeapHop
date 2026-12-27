import { test } from "node:test";
import assert from "node:assert/strict";
import { finishedCounts, lessonStandings, type LessonProgress } from "../../src/core/lesson-progress";

const student = (id: string, full_name: string) => ({ student_id: id, full_name });
const row = (lesson_id: string, student_id: string, finished: boolean): LessonProgress => ({ lesson_id, student_id, opened_at: "2026-12-27T06:00:00Z", finished_at: finished ? "2026-12-27T06:10:00Z" : null });

test("a class splits into finished, opened and not opened, each by name", () => {
  const members = [student("c", "Zara"), student("a", "Ali"), student("b", "Hina"), student("d", "Bilal")];
  const progress = [row("L1", "c", true), row("L1", "b", false), row("L2", "a", true), row("L1", "left", true)];
  const names = Object.fromEntries(Object.entries(lessonStandings("L1", members, progress)).map(([k, v]) => [k, v.map((m) => m.full_name)]));
  assert.deepEqual(names, { finished: ["Zara"], opened: ["Hina"], unopened: ["Ali", "Bilal"] });
});

test("finished lessons are counted for each student; opened ones are not", () => {
  const counts = finishedCounts([row("L1", "a", true), row("L2", "a", true), row("L3", "a", false), row("L1", "b", false)]);
  assert.deepEqual([...counts], [["a", 2]]);
});
