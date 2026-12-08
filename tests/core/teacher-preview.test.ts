import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "../../src/core/interpreter";
import type { TeacherLessonPreviewInput } from "../../src/core/teacher-lessons";
import { inspectTeacherLessonPreview } from "../../src/core/teacher-lesson-preview";

const code = [
  "struct Node { int data; Node* next; };",
  "int main() {",
  "  Node* head = nullptr;",
  "  Node* cur = new Node();",
  "  head = cur;",
  "  return 0;",
  "}",
].join("\n");

const draft = (overrides: Partial<TeacherLessonPreviewInput> = {}): TeacherLessonPreviewInput => ({
  id: "teacher-draft-1",
  title: "Private pointer lesson",
  summary: "Follow the head pointer.",
  code,
  program_input: "",
  checkpoints: [{ line: 5, title: "Move head", text: "Notice where head points.", predict: "head" }],
  ...overrides,
});

test("teacher preview resolves saved checkpoints against the actual trace", () => {
  const r = run(code);
  assert.ok(r.ok);
  const report = inspectTeacherLessonPreview(draft(), r.trace);
  assert.equal(report.ready, true);
  assert.equal(report.traceStatus, "completed");
  assert.equal(report.totalCheckpoints, 1);
  assert.equal(report.placedCheckpoints, 1);
  assert.deepEqual(report.problems, []);
  assert.deepEqual(report.warnings, []);
});

test("teacher preview blocks a checkpoint on a source line that never executes", () => {
  const unreachable = ["int main() {", "  return 0;", "  int value = 42;", "}"].join("\n");
  const r = run(unreachable);
  assert.ok(r.ok);
  const report = inspectTeacherLessonPreview(draft({
    code: unreachable,
    checkpoints: [{ line: 3, text: "This line should execute." }],
  }), r.trace);
  assert.equal(report.ready, false);
  assert.equal(report.placedCheckpoints, 0);
  assert.match(report.problems.join("\n"), /runs 0 time/);
});

test("teacher preview blocks runtime errors and truncated runs", () => {
  const runtimeCode = ["int main() {", "  int* pointer = nullptr;", "  *pointer = 1;", "  return 0;", "}"].join("\n");
  const runtimeError = run(runtimeCode);
  assert.ok(runtimeError.ok);
  const errorReport = inspectTeacherLessonPreview(draft({ code: runtimeCode, checkpoints: [] }), runtimeError.trace);
  assert.equal(errorReport.ready, false);
  assert.match(errorReport.problems.join("\n"), /runtime error/);

  const truncatedCode = ["int main() {", "  while (true) {}", "  return 0;", "}"].join("\n");
  const truncated = run(truncatedCode);
  assert.ok(truncated.ok);
  const truncatedReport = inspectTeacherLessonPreview(draft({ code: truncatedCode, checkpoints: [] }), truncated.trace);
  assert.equal(truncatedReport.ready, false);
  assert.match(truncatedReport.problems.join("\n"), /did not finish/);
});

test("teacher preview accepts checkpoints whose source-line numbers move backwards in loop execution order", () => {
  const loopCode = [
    "int main() {",
    "  int count = 0;",
    "  while (count < 2) {",
    "    count = count + 1;",
    "  }",
    "  return 0;",
    "}",
  ].join("\n");
  const r = run(loopCode);
  assert.ok(r.ok);
  const report = inspectTeacherLessonPreview(draft({
    code: loopCode,
    checkpoints: [
      { line: 4, occurrence: 1, text: "The first loop body has run." },
      { line: 3, occurrence: 2, text: "The condition is checked again." },
    ],
  }), r.trace);
  assert.equal(report.ready, true);
  assert.equal(report.placedCheckpoints, 2);
  assert.deepEqual(report.problems, []);
});

test("teacher preview warns when a draft has no guided checkpoints", () => {
  const simple = "int main() { return 0; }";
  const r = run(simple);
  assert.ok(r.ok);
  const report = inspectTeacherLessonPreview(draft({ code: simple, checkpoints: [] }), r.trace);
  assert.equal(report.ready, true);
  assert.equal(report.totalCheckpoints, 0);
  assert.match(report.warnings.join("\n"), /no guided checkpoints/);
});
