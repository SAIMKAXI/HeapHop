import { test } from "node:test";
import assert from "node:assert/strict";
import { bulkApprovalNotice, classroomErrorMessage, cleanJoinCode, describeExpiry, isCodeExpired, joinPath, MAX_CLASSROOM_STUDENTS, MAX_CLASSROOMS, MAX_STUDENT_CLASSROOMS, parseExpiryDays } from "../../src/core/classrooms";

test("join-code expiry accepts only 1, 7, 14 or 30 days, or never", () => {
  assert.equal(parseExpiryDays("1"), 1);
  assert.equal(parseExpiryDays("7"), 7);
  assert.equal(parseExpiryDays("14"), 14);
  assert.equal(parseExpiryDays("30"), 30);
  assert.equal(parseExpiryDays("never"), null);
  assert.equal(parseExpiryDays("0"), null);
  for (const bad of ["3", "31", "-1", "7.5", "", "abc", null, undefined, 7]) assert.equal(parseExpiryDays(bad), undefined, String(bad));
});

test("expiry descriptions distinguish never, future and past codes", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(describeExpiry(null, now), "Never expires");
  assert.match(describeExpiry("2026-12-11T12:00:00Z", now), /^Expires /);
  assert.match(describeExpiry("2026-12-09T12:00:00Z", now), /^Expired/);
  assert.equal(isCodeExpired(null, now), false);
  assert.equal(isCodeExpired("2026-12-09T12:00:00Z", now), true);
  assert.equal(isCodeExpired("2026-12-11T12:00:00Z", now), false);
});

test("classroom errors explain the classroom limits and archived state", () => {
  assert.equal(MAX_CLASSROOMS, 5);
  assert.equal(MAX_CLASSROOM_STUDENTS, 70);
  assert.equal(MAX_STUDENT_CLASSROOMS, 3);
  assert.match(classroomErrorMessage("limit") ?? "", /5 classrooms \(archived ones count too\)/);
  assert.match(classroomErrorMessage("classfull") ?? "", /70 students/);
  assert.match(classroomErrorMessage("studentlimit") ?? "", /already in 3 classrooms/);
  assert.match(classroomErrorMessage("archived") ?? "", /archived/);
  assert.equal(classroomErrorMessage(undefined), undefined);
  assert.ok(classroomErrorMessage("anything-else"));
});

test("join links and pasted codes give the same clean code; anything else gives none", () => {
  assert.equal(joinPath("ABCDEF0123"), "/classroom?code=ABCDEF0123");
  assert.equal(cleanJoinCode(" abcde f0123 "), "ABCDEF0123");
  for (const bad of ["", "ABC", "GHIJKLMNOP", "ABCDEF01234", "<script>", undefined, ["ABCDEF0123"]]) assert.equal(cleanJoinCode(bad), undefined, String(bad));
});

test("approving several students says who got in and why the others did not", () => {
  const none = { full: 0, studentLimit: 0, gone: 0, failed: 0 };
  assert.deepEqual(bulkApprovalNotice(1, none), { kind: "ok", text: "1 student approved." });
  assert.deepEqual(bulkApprovalNotice(12, { ...none, gone: 1 }), { kind: "ok", text: "12 students approved. 1 request was no longer waiting." });
  const mixed = bulkApprovalNotice(3, { ...none, full: 2, studentLimit: 1 });
  assert.equal(mixed.kind, "error");
  assert.match(mixed.text, /3 students approved\. The classroom is full \(70\), so 2 students could not join\. 1 student could not join/);
  assert.match(bulkApprovalNotice(0, { ...none, failed: 2 }).text, /No students were approved/);
});
