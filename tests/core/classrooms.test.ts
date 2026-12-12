import { test } from "node:test";
import assert from "node:assert/strict";
import { classroomErrorMessage, describeExpiry, isCodeExpired, MAX_ACTIVE_CLASSROOMS, parseExpiryDays } from "../../src/core/classrooms";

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

test("classroom errors explain the active-classroom limit and archived state", () => {
  assert.equal(MAX_ACTIVE_CLASSROOMS, 5);
  assert.match(classroomErrorMessage("limit") ?? "", /5 active classrooms/);
  assert.match(classroomErrorMessage("archived") ?? "", /archived/);
  assert.equal(classroomErrorMessage(undefined), undefined);
  assert.ok(classroomErrorMessage("anything-else"));
});
