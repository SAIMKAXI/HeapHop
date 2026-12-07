import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTeacherLessonDraft, TEACHER_LESSON_TOPICS } from "../../src/core/teacher-lessons";
import { RULES } from "../../src/server/rate-limit";

const form = (values: Record<string, string>) => ({ get: (key: string) => values[key] ?? null });
const valid = {
  title: "  Insert   at the front ",
  summary: "Link the new node before moving head.",
  topic: "lists",
  code: "#include <iostream>\nint main() { return 0; }\n",
  programInput: "10\n20",
};

test("teacher lesson draft validation normalises metadata and preserves C++ source", () => {
  const result = validateTeacherLessonDraft(form(valid));
  assert.deepEqual(result.fields, {});
  assert.equal(result.values.title, "Insert at the front");
  assert.equal(result.input?.topic, "lists");
  assert.equal(result.input?.code, valid.code);
  assert.equal(result.input?.programInput, valid.programInput);
});

test("teacher lesson drafts accept only the supported course topics", () => {
  assert.equal(TEACHER_LESSON_TOPICS.length, 9);
  const invalid = validateTeacherLessonDraft(form({ ...valid, topic: "private-arbitrary-topic" }));
  assert.equal(invalid.input, undefined);
  assert.match(invalid.fields.topic ?? "", /Choose a topic/);
});

test("teacher lesson draft validation rejects missing and oversized fields", () => {
  const result = validateTeacherLessonDraft(form({
    ...valid, title: " ", summary: "s".repeat(501), code: "c".repeat(20001), programInput: "i".repeat(5001),
  }));
  assert.ok(result.fields.title);
  assert.ok(result.fields.summary);
  assert.ok(result.fields.code);
  assert.ok(result.fields.programInput);
});

test("teacher lesson draft validation blocks control characters but allows C++ markup", () => {
  assert.ok(validateTeacherLessonDraft(form({ ...valid, title: "Bad\u0001title" })).fields.title);
  assert.ok(validateTeacherLessonDraft(form({ ...valid, code: "int main() {\u0000return 0;}" })).fields.code);
  assert.equal(validateTeacherLessonDraft(form(valid)).input?.code, valid.code);
});

test("teacher lesson write operations have separate per-teacher rate limits", () => {
  assert.deepEqual(RULES.teacherCreateLesson, { max: 20, seconds: 3600 });
  assert.deepEqual(RULES.teacherWriteLesson, { max: 60, seconds: 3600 });
  assert.deepEqual(RULES.teacherDeleteLesson, { max: 10, seconds: 3600 });
});
