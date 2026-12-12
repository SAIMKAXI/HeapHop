import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTeacherLessonDraft, TEACHER_LESSON_TOPICS } from "../../src/core/teacher-lessons";
import { RULES } from "../../src/server/rate-limit";

const form = (values: Record<string, string | string[]>) => ({
  get: (key: string) => Array.isArray(values[key]) ? values[key][0] ?? null : values[key] ?? null,
  getAll: (key: string) => {
    const value = values[key];
    return Array.isArray(value) ? value : value === undefined ? [] : [value];
  },
});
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
  assert.deepEqual(RULES.teacherRemoveClassroomMember, { max: 20, seconds: 3600 });
});


test("teacher checkpoint validation accepts ordered line stops and trace-derived pointer predictions", () => {
  const result = validateTeacherLessonDraft(form({
    ...valid,
    code: "int main() {\n  Node* head = nullptr;\n  return 0;\n}",
    checkpointLine: ["2", "3"],
    checkpointOccurrence: ["1", "2"],
    checkpointTitle: ["Create the head", "Loop revisits"],
    checkpointText: ["Notice the initial pointer.", "Check the pointer again."],
    checkpointPredict: ["head", ""],
  }));
  assert.deepEqual(result.fields, {});
  assert.deepEqual(result.input?.checkpoints, [
    { line: 2, title: "Create the head", text: "Notice the initial pointer.", predict: "head" },
    { line: 3, occurrence: 2, title: "Loop revisits", text: "Check the pointer again." },
  ]);
});

test("teacher checkpoint validation rejects missing explanations, invalid lines and invalid prediction names", () => {
  const missing = validateTeacherLessonDraft(form({
    ...valid, checkpointLine: ["1"], checkpointOccurrence: ["1"], checkpointTitle: [""], checkpointText: [""], checkpointPredict: [""],
  }));
  assert.match(missing.fields.checkpoints ?? "", /source line and student-facing explanation/);

  const badLine = validateTeacherLessonDraft(form({
    ...valid, checkpointLine: ["999"], checkpointOccurrence: ["1"], checkpointTitle: [""], checkpointText: ["Explain it."], checkpointPredict: [""],
  }));
  assert.match(badLine.fields.checkpoints ?? "", /valid 1-based line/);

  const badPredict = validateTeacherLessonDraft(form({
    ...valid, checkpointLine: ["1"], checkpointOccurrence: ["1"], checkpointTitle: [""], checkpointText: ["Explain it."], checkpointPredict: ["head;drop"],
  }));
  assert.match(badPredict.fields.checkpoints ?? "", /pointer variable name/);
});

test("teacher checkpoints must be unique but may follow backward source-line jumps in loops", () => {
  const duplicate = validateTeacherLessonDraft(form({
    ...valid, checkpointLine: ["1", "1"], checkpointOccurrence: ["1", "1"],
    checkpointTitle: ["", ""], checkpointText: ["First.", "Second."], checkpointPredict: ["", ""],
  }));
  assert.match(duplicate.fields.checkpoints ?? "", /only be used once/);

  const loopCode = [
    "int main() {",
    "  int count = 0;",
    "  while (count < 2) {",
    "    count = count + 1;",
    "  }",
    "  return 0;",
    "}",
  ].join("\n");
  const loopOrder = validateTeacherLessonDraft(form({
    ...valid, code: loopCode, checkpointLine: ["4", "3"], checkpointOccurrence: ["1", "2"],
    checkpointTitle: ["First loop body", "Second loop condition"],
    checkpointText: ["The loop body has run once.", "The loop condition is checked again."],
    checkpointPredict: ["", ""],
  }));
  assert.deepEqual(loopOrder.fields, {});
  assert.deepEqual(loopOrder.input?.checkpoints.map((checkpoint) => [checkpoint.line, checkpoint.occurrence ?? 1]), [[4, 1], [3, 2]]);
  // The preview engine, which has the actual execution trace, is responsible for confirming this order.
});


test("classroom invite operations have conservative per-account rate limits", () => {
  // A teacher may run up to five classrooms, so code rotation allows three per classroom per hour.
  assert.deepEqual(RULES.teacherRotateClassroomCode, { max: 15, seconds: 3600 });
  assert.deepEqual(RULES.teacherCreateClassroom, { max: 10, seconds: 3600 });
  assert.deepEqual(RULES.teacherUpdateClassroom, { max: 30, seconds: 3600 });
  assert.deepEqual(RULES.teacherDecideJoinRequest, { max: 100, seconds: 3600 });
  assert.deepEqual(RULES.studentCancelJoinRequest, { max: 20, seconds: 3600 });
  assert.deepEqual(RULES.teacherShareLesson, { max: 30, seconds: 3600 });
  assert.deepEqual(RULES.studentJoinClassroom, { max: 10, seconds: 3600 });
});
