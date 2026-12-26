import type { LessonCheckpoint } from "./learn";

export const TEACHER_LESSON_TOPICS = [
  { value: "sorting", label: "Sorting & Big-O" },
  { value: "lists", label: "Linked lists" },
  { value: "doubly", label: "Doubly & circular lists" },
  { value: "stacks", label: "Stacks" },
  { value: "queues", label: "Queues" },
  { value: "bst", label: "Binary search trees" },
  { value: "avl", label: "AVL trees" },
  { value: "heaps", label: "Heaps & priority queues" },
  { value: "graphs", label: "Graphs" },
] as const;

export type TeacherLessonTopic = typeof TEACHER_LESSON_TOPICS[number]["value"];
export type TeacherLessonCheckpoint = LessonCheckpoint & { line: number };

export interface TeacherLessonCheckpointDraft {
  line: string;
  occurrence: string;
  title: string;
  text: string;
  predict: string;
}

export interface TeacherLessonPreviewInput {
  id: string;
  title: string;
  summary: string;
  code: string;
  program_input: string;
  checkpoints: TeacherLessonCheckpoint[];
}

export interface TeacherLessonPreviewReport {
  ready: boolean;
  traceStatus: "completed" | "error" | "truncated";
  steps: number;
  totalCheckpoints: number;
  placedCheckpoints: number;
  problems: string[];
  warnings: string[];
}

export interface TeacherLessonRecord {
  id: string;
  title: string;
  summary: string;
  topic: TeacherLessonTopic;
  code: string;
  program_input: string;
  checkpoints: TeacherLessonCheckpoint[];
  shared_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** A lesson as a row in a list: without its program, and with only the number of checkpoints. */
export type TeacherLessonSummary = Pick<TeacherLessonRecord, "id" | "title" | "summary" | "topic" | "updated_at"> & { checkpoints: number };

export interface TeacherLessonDraftValues {
  title: string;
  summary: string;
  topic: string;
  code: string;
  programInput: string;
  checkpoints: TeacherLessonCheckpointDraft[];
}

export type TeacherLessonField = "title" | "summary" | "topic" | "code" | "programInput" | "checkpoints";
export type TeacherLessonFieldErrors = Partial<Record<TeacherLessonField, string>>;

export interface TeacherLessonFormState {
  error?: string;
  fields?: TeacherLessonFieldErrors;
  values?: TeacherLessonDraftValues;
}

export interface TeacherLessonDraftInput extends Omit<TeacherLessonDraftValues, "topic" | "checkpoints"> {
  topic: TeacherLessonTopic;
  checkpoints: TeacherLessonCheckpoint[];
}

const MAX_TITLE = 120;
/** The title of a lesson's copy, still short enough to save. */
export const copyTitle = (title: string) => `Copy of ${title}`.slice(0, MAX_TITLE).trimEnd();

const TOPICS = new Set<string>(TEACHER_LESSON_TOPICS.map((topic) => topic.value));
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const POINTER_PATH = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
const MAX_CHECKPOINTS = 30;

interface FormLike {
  get(name: string): unknown;
  getAll?(name: string): unknown[];
}

function strings(form: FormLike, name: string): string[] {
  const raw = typeof form.getAll === "function" ? form.getAll(name) : [form.get(name)];
  return raw.map((value) => typeof value === "string" ? value : "");
}

export function validateTeacherLessonDraft(form: FormLike): {
  values: TeacherLessonDraftValues;
  fields: TeacherLessonFieldErrors;
  input?: TeacherLessonDraftInput;
} {
  const titleRaw = form.get("title");
  const title = typeof titleRaw === "string" ? titleRaw.trim().replace(/\s+/g, " ") : "";
  const summaryRaw = form.get("summary");
  const summary = typeof summaryRaw === "string" ? summaryRaw.trim() : "";
  const topicRaw = form.get("topic");
  const topic = typeof topicRaw === "string" ? topicRaw : "";
  const codeRaw = form.get("code");
  const code = typeof codeRaw === "string" ? codeRaw.replace(/\r\n?/g, "\n") : "";
  const inputRaw = form.get("programInput");
  const programInput = typeof inputRaw === "string" ? inputRaw.replace(/\r\n?/g, "\n") : "";

  const lineValues = strings(form, "checkpointLine");
  const occurrenceValues = strings(form, "checkpointOccurrence");
  const titleValues = strings(form, "checkpointTitle");
  const textValues = strings(form, "checkpointText");
  const predictValues = strings(form, "checkpointPredict");
  const rowCount = Math.max(lineValues.length, occurrenceValues.length, titleValues.length, textValues.length, predictValues.length);
  const checkpointDrafts: TeacherLessonCheckpointDraft[] = [];
  const checkpoints: TeacherLessonCheckpoint[] = [];
  const fields: TeacherLessonFieldErrors = {};

  const values: TeacherLessonDraftValues = {
    title,
    summary,
    topic,
    code,
    programInput,
    checkpoints: checkpointDrafts,
  };

  if (rowCount > MAX_CHECKPOINTS) fields.checkpoints = "A lesson can have up to 30 guided checkpoints.";

  const codeLineCount = code.length ? code.split("\n").length : 0;
  const seen = new Set<string>();

  for (let index = 0; index < Math.min(rowCount, MAX_CHECKPOINTS); index++) {
    const line = (lineValues[index] ?? "").trim();
    const occurrence = (occurrenceValues[index] ?? "1").trim() || "1";
    const checkpointTitle = (titleValues[index] ?? "").trim();
    const text = (textValues[index] ?? "").replace(/\r\n?/g, "\n").trim();
    const predict = (predictValues[index] ?? "").trim();

    const blank = !line && !checkpointTitle && !text && !predict;
    if (blank) continue;

    checkpointDrafts.push({ line, occurrence, title: checkpointTitle, text, predict });

    if (!line || !text) {
      fields.checkpoints ??= "Each checkpoint needs a source line and student-facing explanation.";
      continue;
    }
    if (!/^\d{1,4}$/.test(line) || Number(line) < 1 || Number(line) > codeLineCount) {
      fields.checkpoints ??= "Each checkpoint must point to a valid 1-based line in the C++ program.";
      continue;
    }
    if (!/^\d{1,3}$/.test(occurrence) || Number(occurrence) < 1 || Number(occurrence) > 500) {
      fields.checkpoints ??= "Checkpoint occurrence must be a number from 1 to 500.";
      continue;
    }
    if (checkpointTitle.length > 80 || CONTROL.test(checkpointTitle)) {
      fields.checkpoints ??= "Checkpoint titles must be 80 characters or fewer and contain no control characters.";
      continue;
    }
    if (text.length > 500 || CONTROL.test(text)) {
      fields.checkpoints ??= "Checkpoint explanations must be 500 characters or fewer and contain no control characters.";
      continue;
    }
    if (predict && (predict.length > 80 || !POINTER_PATH.test(predict))) {
      fields.checkpoints ??= "Use a pointer variable name such as head, current or tail for a prediction.";
      continue;
    }

    const lineNumber = Number(line);
    const occurrenceNumber = Number(occurrence);
    const key = lineNumber + ":" + occurrenceNumber;
    if (seen.has(key)) {
      fields.checkpoints ??= "A source line and occurrence can only be used once.";
      continue;
    }
    // Keep the teacher's chosen order. Source-line numbers can move backwards in loops;
    // the trace-backed preview validates the actual execution order and rejects bad sequences.
    seen.add(key);
    const checkpoint: TeacherLessonCheckpoint = { line: lineNumber, text };
    if (occurrenceNumber !== 1) checkpoint.occurrence = occurrenceNumber;
    if (checkpointTitle) checkpoint.title = checkpointTitle;
    if (predict) checkpoint.predict = predict;
    checkpoints.push(checkpoint);
  }

  values.checkpoints = checkpointDrafts;

  if (title.length < 2) fields.title = "Enter a lesson title.";
  else if (title.length > MAX_TITLE) fields.title = `Keep the title under ${MAX_TITLE} characters.`;
  else if (CONTROL.test(title)) fields.title = "The title contains unsupported control characters.";

  if (summary.length > 500) fields.summary = "Keep the summary under 500 characters.";
  else if (CONTROL.test(summary)) fields.summary = "The summary contains unsupported control characters.";

  if (!TOPICS.has(topic)) fields.topic = "Choose a topic from the list.";

  if (!code.trim()) fields.code = "Add the C++ program for this lesson.";
  else if (code.length > 20000) fields.code = "Keep the C++ program under 20,000 characters.";
  else if (CONTROL.test(code)) fields.code = "The C++ program contains unsupported control characters.";

  if (programInput.length > 5000) fields.programInput = "Keep program input under 5,000 characters.";
  else if (CONTROL.test(programInput)) fields.programInput = "Program input contains unsupported control characters.";

  if (Object.keys(fields).length) return { values, fields };
  return {
    values,
    fields,
    input: { title, summary, topic: topic as TeacherLessonTopic, code, programInput, checkpoints },
  };
}
