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

export interface TeacherLessonRecord {
  id: string;
  title: string;
  summary: string;
  topic: TeacherLessonTopic;
  code: string;
  program_input: string;
  checkpoints: unknown[];
  created_at: string;
  updated_at: string;
}

export interface TeacherLessonDraftValues {
  title: string;
  summary: string;
  topic: string;
  code: string;
  programInput: string;
}

export type TeacherLessonField = keyof TeacherLessonDraftValues;
export type TeacherLessonFieldErrors = Partial<Record<TeacherLessonField, string>>;

export interface TeacherLessonFormState {
  error?: string;
  fields?: TeacherLessonFieldErrors;
  values?: TeacherLessonDraftValues;
}

export interface TeacherLessonDraftInput extends Omit<TeacherLessonDraftValues, "topic"> {
  topic: TeacherLessonTopic;
}

const TOPICS = new Set<string>(TEACHER_LESSON_TOPICS.map((topic) => topic.value));
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function validateTeacherLessonDraft(form: { get(name: string): unknown }): {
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

  const values: TeacherLessonDraftValues = { title, summary, topic, code, programInput };
  const fields: TeacherLessonFieldErrors = {};

  if (title.length < 2) fields.title = "Enter a lesson title.";
  else if (title.length > 120) fields.title = "Keep the title under 120 characters.";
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
  return { values, fields, input: { title, summary, topic: topic as TeacherLessonTopic, code, programInput } };
}
