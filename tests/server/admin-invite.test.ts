import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketKey, RULES } from "../../src/server/rate-limit";

test("teacher invitation attempts are rate-limited per administrator", () => {
  assert.deepEqual(RULES.adminCreateTeacher, { max: 5, seconds: 3600 });
});

test("rate-limit bucket keys are deterministic and scoped by action and administrator", () => {
  const secret = "test-secret-that-is-long-enough-for-this-unit-test";
  const first = bucketKey(secret, "adminCreateTeacher", "admin-one");
  assert.equal(first, bucketKey(secret, "adminCreateTeacher", "admin-one"));
  assert.notEqual(first, bucketKey(secret, "adminCreateTeacher", "admin-two"));
  assert.notEqual(first, bucketKey(secret, "adminDelete", "admin-one"));
  assert.match(first, /^[0-9a-f]{64}$/);
});
