// Classroom governance: staff 2FA, several classrooms per teacher, teacher-approved join requests,
// expiring codes, per-classroom sharing and archiving. The database rules behind these pages are
// tested in supabase/tests/module-11-local-assertions.sql; here the fake imitates them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, logIn, STUDENT, TEACHER } from "./harness.mjs";

const SECOND_STUDENT = { email: "second.student@heaphop.test", password: "Second-Student-77", fullName: "Second Student", university: "Air University" };
const NO_MFA_ADMIN = { email: "plain.admin@heaphop.test", password: "Plain-Admin-4242", fullName: "Plain Admin", university: "Air University", role: "admin" };
const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER, SECOND_STUDENT, NO_MFA_ADMIN] });

async function signedInPage(who) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") page.errors.push(message.text()); });
  return { context, page };
}
const go = (page, path) => page.goto(env.origin() + path, { waitUntil: "load" });
/** Submits a form and waits until the resulting page shows a banner matching `expect`. */
async function submit(page, selector, expect) {
  await page.click(selector);
  await page.waitForFunction((source) => {
    const banner = document.querySelector("[data-banner]");
    return banner && new RegExp(source, "i").test(banner.textContent ?? "");
  }, { timeout: 15000 }, expect.source);
}
async function text(page, selector) {
  const el = await page.$(selector);
  if (!el) throw new Error(`${selector} not found on ${page.url()}: ${(await page.$eval("main", (m) => m.textContent).catch(() => "")).slice(0, 400)}`);
  return el.evaluate((node) => node.textContent ?? "");
}

test("an admin without two-factor sign-in must set it up before the dashboard opens", async () => {
  const { context, page } = await signedInPage(NO_MFA_ADMIN);
  await go(page, "/admin");
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, "/account");
  assert.match(await text(page, "[data-mfa-required]"), /must use two-factor authentication/);
  await go(page, "/learn");
  assert.equal(new URL(page.url()).pathname, "/account", "every protected page waits for two-factor setup");
  await context.close();
});

test("a teacher runs a classroom: create, approve a join request, share a lesson, then archive", async () => {
  await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Reversing a list", summary: "Three pointers." });
  const teacher = await signedInPage(TEACHER);
  const student = await signedInPage(STUDENT);

  // Create a second classroom with a seven-day code.
  await go(teacher.page, "/teacher/classroom");
  assert.equal(await teacher.page.$$eval("[data-classroom-list] [data-classroom-card]", (cards) => cards.length), 1, "every teacher starts with one classroom");
  await Promise.all([teacher.page.waitForSelector("#classroom-name"), teacher.page.click("[data-new-classroom]")]);
  await teacher.page.type("#classroom-name", "DSA Lab Section B");
  await teacher.page.select("#classroom-expiry", "7");
  await submit(teacher.page, "[data-create-classroom] button[type=submit]", /Classroom created/);
  assert.match(new URL(teacher.page.url()).pathname, /^\/teacher\/classroom\/[0-9a-f-]{36}$/);
  assert.equal(await text(teacher.page, "[data-classroom-name]"), "DSA Lab Section B");
  assert.match(await text(teacher.page, "[data-code-expiry]"), /^Expires /);
  const classroomUrl = teacher.page.url();
  const code = (await text(teacher.page, "[data-classroom-code]")).trim();

  // The student's code creates a request, not a membership.
  await go(student.page, "/classroom");
  await student.page.type("#classroom-join-code", code);
  await submit(student.page, "[data-join-form] button[type=submit]", /Request sent/);
  assert.match(await text(student.page, "[data-pending-requests]"), /DSA Lab Section B/);
  assert.equal(await student.page.$("[data-enrolled-classroom]"), null, "not enrolled before approval");

  // The teacher approves and shares a lesson with this classroom only.
  await go(teacher.page, new URL(classroomUrl).pathname);
  assert.match(await text(teacher.page, "[data-join-requests]"), /Test Student/);
  await submit(teacher.page, "[data-join-requests] [data-approve-request]", /Request approved/);
  assert.match(await text(teacher.page, "[data-classroom-members]"), /Test Student/);
  await teacher.page.click("[data-classroom-tab=shared]");
  await submit(teacher.page, "[data-share-list='lesson'] [data-toggle-sharing]", /Shared\. Students in that classroom can open it/);
  assert.match(await text(teacher.page, "[data-share-list='lesson']"), /Shared with this classroom/);

  await go(student.page, "/classroom");
  assert.equal(await student.page.$("[data-pending-requests]"), null);
  assert.match(await text(student.page, "[data-enrolled-classroom]"), /DSA Lab Section B[\s\S]*Reversing a list/);

  // Archive: read-only for everyone, but the student keeps what was shared.
  await go(teacher.page, new URL(classroomUrl).pathname);
  await teacher.page.click("[data-classroom-tab=settings]");
  await teacher.page.click("[data-archive-classroom] summary");
  await submit(teacher.page, "[data-toggle-archive]", /Classroom archived/);
  assert.equal(await teacher.page.$("[data-share-list='lesson'] [data-toggle-sharing]"), null, "sharing is frozen");
  assert.equal(await teacher.page.$("[data-rotate-code]"), null, "the code cannot be changed");

  await go(student.page, "/classroom");
  assert.ok(await student.page.$("[data-archived-badge]"));
  assert.match(await text(student.page, "[data-enrolled-classroom]"), /Reversing a list/);

  const other = await signedInPage(SECOND_STUDENT);
  await go(other.page, "/classroom");
  await other.page.type("#classroom-join-code", code);
  await submit(other.page, "[data-join-form] button[type=submit]", /invalid, has expired, or belongs to an archived classroom/);

  for (const p of [teacher.page, student.page, other.page]) assert.deepEqual(p.errors, []);
  for (const c of [teacher.context, student.context, other.context]) await c.close();
});

test("a teacher can have at most five classrooms, archived ones included; deleting one frees a place", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await go(page, "/teacher/classroom");
  const total = () => page.$$eval("[data-classroom-card]", (cards) => cards.length);
  for (let n = await total(); n < 5; n++) {
    await go(page, "/teacher/classroom/new");
    await page.type("#classroom-name", `Section ${n + 1}`);
    await submit(page, "[data-create-classroom] button[type=submit]", /Classroom created/);
    await go(page, "/teacher/classroom");
  }
  assert.equal(await total(), 5);
  assert.ok(await page.$("[data-archived-classrooms]"), "an archived classroom is among the five");
  assert.ok(await page.$("[data-classroom-limit]"), "the limit notice replaces the button");
  assert.equal(await page.$("[data-new-classroom]"), null);
  await go(page, "/teacher/classroom/new");
  assert.ok(await page.$("[data-classroom-limit]"), "the create form is replaced by the limit notice");
  await go(page, "/teacher/classroom");

  // Delete one: the wrong name is refused, the right name deletes it and frees the place.
  await page.click("[data-classroom-list] [data-classroom-card]");
  await page.waitForSelector("[data-delete-classroom]");
  const name = (await text(page, "[data-classroom-name]")).trim();
  // The open tab is in the address, so a reload keeps it.
  await page.click("[data-classroom-tab=settings]");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("[data-classroom-tab=settings][aria-selected=true]");
  await page.click("[data-delete-classroom] summary");
  await page.type("[data-confirm-classroom-name]", "not the name");
  await submit(page, "[data-confirm-delete-classroom]", /exact name/);
  // The box stays open where it was, ready for the right name.
  await page.type("[data-confirm-classroom-name]", name);
  await submit(page, "[data-confirm-delete-classroom]", /Classroom deleted/);
  assert.equal(new URL(page.url()).pathname, "/teacher/classroom");
  assert.equal(await total(), 4);
  assert.ok(await page.$("[data-new-classroom]"), "a classroom can be created again");
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a student's page shows the approval without a reload", async () => {
  const teacher = await signedInPage(TEACHER);
  const student = await signedInPage(SECOND_STUDENT);
  await go(teacher.page, "/teacher/classroom");
  const room = await teacher.page.$eval("[data-classroom-list] [data-classroom-card]", (a) => new URL(a.href).pathname);
  await go(teacher.page, room);
  const code = (await text(teacher.page, "[data-classroom-code]")).trim();
  await go(student.page, "/classroom");
  await student.page.type("#classroom-join-code", code);
  await submit(student.page, "[data-join-form] button[type=submit]", /Request sent/);
  await student.page.$eval("#classroom-join-code", (el) => el.blur());

  await go(teacher.page, room);
  await submit(teacher.page, "[data-join-requests] [data-approve-request]", /Request approved/);

  // The student comes back to the tab: the page refreshes itself.
  await student.page.evaluate(() => { window.__sameDocument = true; });
  await student.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await student.page.waitForSelector("[data-enrolled-classroom]", { timeout: 15000 });
  assert.equal(await student.page.evaluate(() => window.__sameDocument), true, "no reload happened");
  assert.equal(new URL(student.page.url()).pathname, "/classroom");
  for (const c of [teacher.context, student.context]) await c.close();
});
