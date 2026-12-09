import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTeacherAccountPayload, validateTeacherPassword } from "../../supabase/functions/_shared/teacher-validation";
import { rateLimitBucket } from "../../supabase/functions/_shared/rate-limit";
import { createHash } from "node:crypto";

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
  assert.equal(validateTeacherPassword("Orbit-Blue-Maple-91!", "ada@example.com"), null);
  assert.ok(validateTeacherPassword("weak", "ada@example.com"));
  assert.ok(validateTeacherPassword("Ada-Teacher-91!", "ada@example.com"));
});

test("Edge Function rate-limit buckets use a server-secret HMAC", async () => {
  const secret = "service-role-secret-for-test-only-0123456789";
  const userId = "00000000-0000-4000-8000-000000000001";
  const bucket = await rateLimitBucket(secret, "adminCreateTeacher", userId);
  assert.match(bucket, /^[a-f0-9]{64}$/);
  assert.equal(bucket, await rateLimitBucket(secret, "adminCreateTeacher", userId));
  assert.notEqual(bucket, await rateLimitBucket("different-test-secret-012345678901", "adminCreateTeacher", userId));
  assert.notEqual(bucket, await rateLimitBucket(secret, "adminDeleteTeacher", userId));
  const predictable = createHash("sha256").update(`adminCreateTeacher:${userId}`).digest("hex");
  assert.notEqual(bucket, predictable);
});
