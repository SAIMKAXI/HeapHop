// The checkpoints of a lesson while a teacher edits it: they stay on their lines when the code
// changes, and keep the order in which the program reaches them.
import { askablePointers, resolveLesson, runsOfLine } from "./learn";
import { MAX_CHECKPOINTS, type TeacherLessonCheckpoint, type TeacherLessonCheckpointDraft } from "./teacher-lessons";
import type { TraceModel } from "./trace";

export interface CheckpointRow extends TeacherLessonCheckpointDraft {
  /** Names the row while the page is open; it is not saved. */
  id: number;
  /** The text of its line after that line was deleted, so pasting the line back finds it again. */
  lost?: string;
}

export function checkpointRows(saved: TeacherLessonCheckpoint[]): CheckpointRow[] {
  return saved.map((c, id) => ({ id, line: String(c.line ?? ""), occurrence: String(c.occurrence ?? 1), title: c.title ?? "", text: c.text, predict: c.predict ?? "" }));
}

/** An empty checkpoint for a line, at its first run that has none yet. Null when the lesson is full. */
export function newCheckpoint(rows: CheckpointRow[], line: number): CheckpointRow | null {
  if (rows.length >= MAX_CHECKPOINTS) return null;
  const taken = new Set(rows.filter((r) => Number(r.line) === line).map((r) => Number(r.occurrence)));
  let occurrence = 1;
  while (taken.has(occurrence)) occurrence++;
  return { id: Math.max(-1, ...rows.map((r) => r.id)) + 1, line: String(line), occurrence: String(occurrence), title: "", text: "", predict: "" };
}

/** The rows after the code was edited: each one follows its line up or down. */
export function followCode(rows: CheckpointRow[], before: string, after: string): CheckpointRow[] {
  const old = before.split("\n");
  const now = after.split("\n");
  const shorter = Math.min(old.length, now.length);
  let top = 0;
  while (top < shorter && old[top] === now[top]) top++;
  let bottom = 0;
  while (bottom < shorter - top && old[old.length - 1 - bottom] === now[now.length - 1 - bottom]) bottom++;
  // Lines top+1 to lastOld were replaced by lines top+1 to lastNow.
  const lastOld = old.length - bottom;
  const lastNow = now.length - bottom;

  return rows.map((row) => {
    if (row.lost !== undefined) {
      const back = now.slice(top, lastNow).indexOf(row.lost);
      if (back >= 0) return { ...row, line: String(top + back + 1), lost: undefined };
    }
    const line = Number(row.line);
    if (!line || line <= top) return row;
    if (line > lastOld) return lastNow === lastOld ? row : { ...row, line: String(line + lastNow - lastOld) };
    if (line <= lastNow) return row;
    return { ...row, line: String(Math.max(1, Math.min(lastNow + 1, now.length))), lost: old[line - 1] };
  });
}

export interface CheckpointCheck {
  /** How many times the program runs its line. */
  runs: number;
  /** The pointers its question can ask about. */
  pointers: string[];
  /** Why students would not stop here; empty when they do. */
  problem: string;
}

const place = (row: CheckpointRow, model: TraceModel) => resolveLesson({
  id: "", title: "", summary: "", code: "",
  checkpoints: [{ line: Number(row.line), occurrence: Number(row.occurrence), text: row.text, predict: row.predict || undefined }],
}, model).checkpoints[0];

/** What a run of the program says about one checkpoint. */
export function checkCheckpoint(row: CheckpointRow, model: TraceModel): CheckpointCheck {
  const done = runsOfLine(model, Number(row.line));
  const step = done[Number(row.occurrence) - 1];
  const check = { runs: done.length, pointers: step === undefined ? [] : askablePointers(model, step), problem: "" };
  if (!done.length) check.problem = `Line ${row.line || "?"} never runs, so students would not stop here.`;
  else if (!Number(row.occurrence)) check.problem = "Choose which run of the line to stop at.";
  else if (step === undefined) check.problem = `Line ${row.line} runs ${done.length === 1 ? "only once" : `only ${done.length} times`}.`;
  else if (!place(row, model)) check.problem = `${row.predict} does not point to a node after this line, so it can't be asked about.`;
  return check;
}

/** The rows in the order the program reaches them. A row it never reaches keeps its place. */
export function inRunOrder(rows: CheckpointRow[], model: TraceModel): CheckpointRow[] {
  const reached = rows.flatMap((row) => {
    const at = place(row, model);
    return at ? [{ row, step: at.step, done: at.prediction?.revealStep ?? at.step }] : [];
  });
  const sorted = [...reached].sort((a, b) => a.step - b.step || a.done - b.done).map((r) => r.row);
  if (sorted.every((row, i) => row === reached[i].row)) return rows;
  const placed = new Set(sorted);
  return rows.map((row) => (placed.has(row) ? sorted.shift()! : row));
}
