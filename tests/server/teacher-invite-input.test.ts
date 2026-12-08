import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isSafeTeacherInviteRedirect,
  validateTeacherInvitePayload,
} from "../../supabase/functions/admin-create-teacher/validation";

test("teacher invite payload normalizes and validates values", () => {
  assert.deepEqual(
    validateTeacherInvitePayload({
      fullName: "  Ada   Lovelace ",
      email: " ADA@EXAMPLE.COM ",
      university: "  Air   University ",
    }),
    { fullName: "Ada Lovelace", email: "ada@example.com", university: "Air University" },
  );
});

test("teacher invite payload rejects unsafe or invalid input", () => {
  assert.equal(validateTeacherInvitePayload({
    fullName: "<script>",
    email: "ada@example.com",
    university: "Air University",
  }), null);
  assert.equal(validateTeacherInvitePayload({
    fullName: "Ada Lovelace",
    email: "not-an-email",
    university: "Air University",
  }), null);
  assert.equal(validateTeacherInvitePayload({
    fullName: "Ada Lovelace",
    email: "ada@example.com",
    university: "A",
  }), null);
});

test("teacher invite redirect accepts the isolated OTP page and the exact legacy route during rollout", () => {
  assert.equal(
    isSafeTeacherInviteRedirect("https://heaphop.vercel.app/accept-teacher-invitation"),
    true,
  );
  assert.equal(
    isSafeTeacherInviteRedirect("https://heaphop.vercel.app/auth/callback?next=%2Freset-password"),
    true,
  );
  assert.equal(isSafeTeacherInviteRedirect("https://evil.example/accept-teacher-invitation"), false);
  assert.equal(isSafeTeacherInviteRedirect("https://heaphop.vercel.app/accept-teacher-invitation?next=https://evil.example"), false);
  assert.equal(isSafeTeacherInviteRedirect("https://heaphop.vercel.app/auth/callback?next=https://evil.example"), false);
  assert.equal(isSafeTeacherInviteRedirect("https://heaphop.vercel.app/"), false);
});
