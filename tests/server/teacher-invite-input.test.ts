import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTeacherAccountPayload, validateTeacherPassword } from "../../supabase/functions/admin-create-teacher/validation";

test("teacher account payload normalizes identity fields and accepts a strong admin-issued password", () => {
  assert.deepEqual(validateTeacherAccountPayload({
    fullName: "  Ada   Lovelace ", email: " ADA@EXAMPLE.COM ",
    university: "  Air   University ", password: "Initial-Teacher-91!",
  }), {
    fullName: "Ada Lovelace", email: "ada@example.com",
    university: "Air University", password: "Initial-Teacher-91!",
  });
});

test("teacher account payload rejects invalid identity fields and weak passwords", () => {
  for (const payload of [
    { fullName: "<script>", email: "ada@example.com", university: "Air University", password: "Initial-Teacher-91!" },
    { fullName: "Ada Lovelace", email: "bad", university: "Air University", password: "Initial-Teacher-91!" },
    { fullName: "Ada Lovelace", email: "ada@example.com", university: "A", password: "Initial-Teacher-91!" },
    { fullName: "Ada Lovelace", email: "ada@example.com", university: "Air University", password: "weak" },
  ]) assert.equal(validateTeacherAccountPayload(payload), null);
});

test("teacher password change applies the same strong-password rules", () => {
  assert.equal(validateTeacherPassword("Teacher-New-Password-91!", "ada@example.com"), null);
  assert.ok(validateTeacherPassword("weak", "ada@example.com"));
  assert.ok(validateTeacherPassword("Ada-Teacher-91!", "ada@example.com"));
});
