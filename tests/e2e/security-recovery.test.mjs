// Security clean-up: leaked passwords are refused, staff messages don't mention the admin,
// the admin can recover with a one-time code, the admin can reset a teacher's two-factor
// sign-in, and a brief failure to read the account keeps the visitor signed in.
// The database side is tested in supabase/tests/module-12-local-assertions.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, setupBrowser, logIn, TEACHER } from "./harness.mjs";
import { LEAKED_TEST_PASSWORD, totp } from "./fake-supabase.mjs";

const SECRET = "JBSWY3DPEHPK3PXP"; // the fixtures' authenticator secret
const CODE_ADMIN = { email: "code.admin@heaphop.test", password: "Code-Admin-4242", fullName: "Code Admin", university: "Air University", role: "admin", mfa: "factor" };
const LOST_TEACHER = { email: "lost.teacher@heaphop.test", password: "Lost-Teacher-4242", fullName: "Lost Teacher", university: "Air University", role: "teacher", mfa: "factor" };
const NEW_TEACHER = { email: "new.teacher@heaphop.test", password: "New-Teacher-4242", fullName: "New Teacher", university: "Air University", role: "teacher" };
const RESET_USER = { email: "reset.user@heaphop.test", password: "Reset-User-4242!", fullName: "Reset User", university: "Air University" };
const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER, CODE_ADMIN, LOST_TEACHER, NEW_TEACHER, RESET_USER] });

async function page(context) {
  const p = await context.newPage();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  return p;
}
const go = (p, path) => p.goto(env.origin() + path, { waitUntil: "load" });
const path = (p) => new URL(p.url()).pathname + new URL(p.url()).search;
const textOf = (p, selector) => p.$eval(selector, (el) => el.textContent ?? "");
async function submitAndWait(p, selector) {
  await Promise.all([p.waitForNavigation({ waitUntil: "load" }).catch(() => {}), p.click(selector)]);
}
/** Password sign-in that stops at the two-factor step. */
async function passwordOnly(context, who) {
  const p = await page(context);
  await go(p, "/login");
  await p.type("#f-email", who.email);
  await p.type("#f-password", who.password);
  await submitAndWait(p, "[data-login-form] button[type=submit]");
  assert.equal(new URL(p.url()).pathname, "/login/mfa");
  return p;
}

test("forgot-password recovery changes the password and revokes other device sessions", async () => {
  // A second device remains signed in while the recovery link is used elsewhere.
  const otherContext = await env.browser().createBrowserContext();
  const other = await page(otherContext);
  await go(other, "/login");
  await other.type("#f-email", RESET_USER.email);
  await other.type("#f-password", RESET_USER.password);
  await submitAndWait(other, "[data-login-form] button[type=submit]");
  assert.equal(path(other), "/learn");
  assert.equal((await env.supabase().state()).sessions.filter((s) => s.email === RESET_USER.email).length, 1);

  const recoveryContext = await env.browser().createBrowserContext();
  const recovery = await page(recoveryContext);
  await go(recovery, "/forgot-password");
  await recovery.type("#f-email", RESET_USER.email);
  await recovery.click("[data-forgot-form] button[type=submit]");
  await recovery.waitForSelector("[data-banner='ok']");
  assert.match(await textOf(recovery, "[data-banner='ok']"), /If reset\.user@heaphop\.test has a HeapHop account/);

  const code = await env.supabase().linkCode(RESET_USER.email);
  assert.ok(code, "the fake email provider captured a one-time recovery code");
  await go(recovery, `/auth/callback?code=${encodeURIComponent(code)}`);
  await recovery.waitForSelector("[data-reset-form]");
  await recovery.type("#f-password", "Fresh-Reset-4242!");
  await recovery.type("#f-confirm", "Fresh-Reset-4242!");
  await recovery.click("[data-reset-form] button[type=submit]");
  await recovery.waitForSelector("[data-continue]");
  assert.match(await textOf(recovery, "[data-banner='ok']"), /other devices will need to sign in again when their current access tokens expire/i);
  assert.equal((await env.supabase().state()).sessions.filter((s) => s.email === RESET_USER.email).length, 1,
    "the recovery session remains while the previous device session is revoked");

  const oldContext = await env.browser().createBrowserContext();
  const oldAttempt = await page(oldContext);
  await go(oldAttempt, "/login");
  await oldAttempt.type("#f-email", RESET_USER.email);
  await oldAttempt.type("#f-password", RESET_USER.password);
  await oldAttempt.click("[data-login-form] button[type=submit]");
  await oldAttempt.waitForSelector("[data-banner='error']");
  assert.match(await textOf(oldAttempt, "[data-banner='error']"), /Email or password is wrong/);

  const newContext = await env.browser().createBrowserContext();
  const newAttempt = await page(newContext);
  await go(newAttempt, "/login");
  await newAttempt.type("#f-email", RESET_USER.email);
  await newAttempt.type("#f-password", "Fresh-Reset-4242!");
  await submitAndWait(newAttempt, "[data-login-form] button[type=submit]");
  assert.equal(path(newAttempt), "/learn", "the newly chosen password works");
  assert.deepEqual([...other.errors, ...recovery.errors, ...oldAttempt.errors, ...newAttempt.errors], []);
  await env.supabase().resetLimits();

  await otherContext.close();
  await recoveryContext.close();
  await oldContext.close();
  await newContext.close();
});

test("sign-up refuses a password that appears in a data breach", async () => {
  const context = await env.browser().createBrowserContext();
  const p = await page(context);
  await go(p, "/signup");
  await p.type("#f-fullName", "Breach Person");
  await p.type("#f-email", "breach.person@heaphop.test");
  await p.type("#f-password", LEAKED_TEST_PASSWORD);
  await p.type("#f-confirm", LEAKED_TEST_PASSWORD);
  await p.click("[data-signup-next]");
  await p.waitForSelector("[data-signup-step='2'][aria-hidden='false']");
  await p.select("#f-countryCode", "PK");
  await p.type("#f-university", "Air University");
  await p.click("[data-signup-form] button[type=submit]");
  await p.waitForSelector("[data-field-error=password]", { timeout: 15000 });
  assert.match(await textOf(p, "[data-field-error=password]"), /data breach/);
  assert.deepEqual(p.errors, []);
  await context.close();
});

test("a new teacher is told 2FA is required for their account, with no word about admin accounts", async () => {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), NEW_TEACHER);
  const p = await page(context);
  await go(p, "/teacher");
  assert.equal(path(p), "/account");
  const notice = await textOf(p, "[data-mfa-required]");
  assert.match(notice, /Your account must use two-factor authentication/);
  assert.doesNotMatch(await textOf(p, "main"), /admin/i);
  await context.close();
});

test("the admin saves recovery codes, then uses one after losing the authenticator", async () => {
  // Sign in normally (password + authenticator) and create the codes.
  const first = await env.browser().createBrowserContext();
  const p = await passwordOnly(first, CODE_ADMIN);
  await p.type("#f-code", totp(SECRET));
  await submitAndWait(p, "[data-mfa-form] button[type=submit]");
  await go(p, "/account");
  await p.click("[data-settings-tab='security']");
  assert.match(await textOf(p, "[data-recovery-codes-left]"), /no recovery codes/i);
  await p.click("[data-create-recovery-codes]");
  await p.waitForSelector("[data-recovery-code-list] li");
  const codes = await p.$$eval("[data-recovery-code-list] li", (items) => items.map((li) => li.textContent));
  assert.equal(codes.length, 10);
  assert.ok(codes.every((c) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(c)), codes.join(" "));
  await go(p, "/account");
  await p.click("[data-settings-tab='security']");
  assert.match(await textOf(p, "[data-recovery-codes-left]"), /10 unused recovery codes/);
  await first.close();

  // Lost phone: password, then a recovery code.
  const second = await env.browser().createBrowserContext();
  const q = await passwordOnly(second, CODE_ADMIN);
  await q.click("[data-lost-authenticator]");
  await q.type("#f-recoveryCode", "AAAAA-BBBBB");
  await q.click("[data-recovery-form] button[type=submit]");
  await q.waitForSelector("[data-field-error=recoveryCode]");
  await q.$eval("#f-recoveryCode", (el) => { el.value = ""; });
  await q.type("#f-recoveryCode", codes[3].toLowerCase());
  await submitAndWait(q, "[data-recovery-form] button[type=submit]");
  assert.equal(path(q), "/account", "a new authenticator must be set up first");
  await q.click("[data-settings-tab='security']");
  assert.ok(await q.$("[data-mfa-start]"), "the old authenticator is gone");
  await go(q, "/admin");
  assert.equal(path(q), "/account", "the dashboard waits for the new authenticator");
  assert.deepEqual([...p.errors, ...q.errors], []);
  await second.close();
});

test("the admin resets a teacher's two-factor sign-in after confirming their own code", async () => {
  const admin = await env.browser().createBrowserContext();
  await logIn(admin, env.origin(), ADMIN);
  const p = await page(admin);
  await go(p, "/admin");
  await p.click("#admin-teachers-tab");
  const row = `[data-mfa-reset-row="${LOST_TEACHER.email}"]`;
  await p.click(`${row} summary`);
  await p.type(`${row} input[name=adminCode]`, "000000");
  await p.click(`${row} button[type=submit]`);
  await p.waitForSelector("[data-mfa-reset-banner] [data-banner=error]");
  await p.$eval(`${row} input[name=adminCode]`, (el) => { el.value = ""; });
  await p.type(`${row} input[name=adminCode]`, totp(SECRET));
  await p.click(`${row} button[type=submit]`);
  await p.waitForSelector("[data-mfa-reset-banner] [data-banner=ok]");
  assert.match(await textOf(p, "[data-mfa-reset-banner]"), /lost\.teacher@heaphop\.test/);
  await admin.close();

  // The teacher signs in with only a password and must set up a new authenticator.
  const teacher = await env.browser().createBrowserContext();
  await logIn(teacher, env.origin(), LOST_TEACHER);
  const t = await page(teacher);
  await go(t, "/teacher");
  assert.equal(path(t), "/account");
  await teacher.close();
});

test("if the account can't be read for a moment, the visitor sees 'try again' and stays signed in", async () => {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), TEACHER);
  const p = await page(context);
  await env.supabase().profilesDown(true);
  try {
    const res = await go(p, "/teacher");
    assert.equal(res?.status(), 503);
    assert.ok(await p.$("[data-unavailable]"));
  } finally {
    await env.supabase().profilesDown(false);
  }
  const res = await go(p, "/teacher");
  assert.equal(res?.status(), 200);
  assert.equal(new URL(p.url()).pathname, "/teacher", "the session survived the outage");
  await context.close();
});

test("a session the database refuses (401) is signed out, not shown the 'try again' page", async () => {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), TEACHER);
  const p = await page(context);
  await env.supabase().profilesDown(401);
  try {
    await go(p, "/teacher");
    assert.equal(new URL(p.url()).pathname, "/login");
    assert.equal(await p.$("[data-unavailable]"), null);
  } finally {
    await env.supabase().profilesDown(false);
  }
  await context.close();
});
