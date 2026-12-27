import { test } from "node:test";
import assert from "node:assert/strict";
import { RULES, signRateLimitRequest } from "../../src/server/rate-limit";
import { MAX_CLASSROOM_STUDENTS } from "../../src/core/classrooms";

const SECRET = "unit-test-secret-that-is-never-used-outside-tests-123456";

test("rate-limit request signatures are deterministic and bind the timestamp and exact body", () => {
  const timestamp = "1796900000";
  const body = JSON.stringify({ rule: "loginIp", who: "203.0.113.8", max: 20, seconds: 600 });
  const signature = signRateLimitRequest(SECRET, timestamp, body);
  assert.match(signature, /^[0-9a-f]{64}$/);
  assert.equal(signRateLimitRequest(SECRET, timestamp, body), signature);
  assert.notEqual(signRateLimitRequest(SECRET, String(Number(timestamp) + 1), body), signature);
  assert.notEqual(signRateLimitRequest(SECRET, timestamp, body.replace("203.0.113.8", "203.0.113.9")), signature);
  assert.notEqual(signRateLimitRequest(SECRET + "x", timestamp, body), signature);
});

test("every application rate-limit policy has bounded positive values", () => {
  for (const policy of Object.values(RULES)) {
    assert.ok(Number.isInteger(policy.max) && policy.max >= 1 && policy.max <= 100);
    assert.ok(Number.isInteger(policy.seconds) && policy.seconds >= 10 && policy.seconds <= 86400);
  }
});

test("a full classroom can sign up and log in from one campus address, while one email stays limited", () => {
  assert.ok(RULES.signupIp.max >= MAX_CLASSROOM_STUDENTS && RULES.loginIp.max >= MAX_CLASSROOM_STUDENTS);
  assert.ok(RULES.signupEmail.max <= 5 && RULES.loginEmail.max <= 8);
});
