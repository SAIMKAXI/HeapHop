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

test("teacher invite redirect accepts only the production password-reset callback", () => {
  assert.equal(
    isSafeTeacherInviteRedirect("https://heaphop.vercel.app/auth/callback?next=%2Freset-password"),
    true,
  );
  assert.equal(isSafeTeacherInviteRedirect("https://evil.example/auth/callback?next=%2Freset-password"), false);
  assert.equal(isSafeTeacherInviteRedirect("https://heaphop.vercel.app/auth/callback?next=https://evil.example"), false);
  assert.equal(isSafeTeacherInviteRedirect("https://heaphop.vercel.app/"), false);
});
