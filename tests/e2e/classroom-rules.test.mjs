// Classroom rules seen by people: the wait after a rejection, the three-classroom limit for
// students, leaving a classroom, forms that can't be sent twice, and deleting the only teacher with everything they made. The database rules are
// tested in supabase/tests/module-13 and module-14-local-assertions.sql; here the fake imitates them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, setupBrowser, logIn, STUDENT, TEACHER } from "./harness.mjs";

const OTHER_TEACHER = { ...TEACHER, email: "clicks@heaphop.test", fullName: "Clicking Teacher" };
const NEW_STUDENT = { ...STUDENT, email: "new-student@heaphop.test", fullName: "New Student" };
const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER] });

async function signedInPage(who) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  return { context, page };
}
const go = (page, path) => page.goto(env.origin() + path, { waitUntil: "load" });
const text = (page, selector) => page.$eval(selector, (el) => el.textContent ?? "");
async function submit(page, selector, expect) {
  await page.click(selector);
  await page.waitForFunction((source) => {
    const banner = document.querySelector("[data-banner]");
    return banner && new RegExp(source, "i").test(banner.textContent ?? "");
  }, { timeout: 15000 }, expect.source);
}
async function newClassroom(page, name) {
  await go(page, "/teacher/classroom/new");
  await page.type("#classroom-name", name);
  await submit(page, "[data-create-classroom] button[type=submit]", /Classroom created/);
  return { url: new URL(page.url()).pathname, code: (await text(page, "[data-classroom-code]")).trim() };
}
async function ask(page, code, expect) {
  await go(page, "/classroom");
  // Someone already in a classroom opens the form with the button at the top.
  if (await page.$("[data-join-classroom]")) await page.click("[data-join-classroom] summary");
  await page.type("#classroom-join-code", code);
  await submit(page, "[data-join-form] button[type=submit]", expect);
}

test("after a rejection the student must wait 10 hours; at three classrooms they can't ask for a fourth", async () => {
  const teacher = await signedInPage(TEACHER);
  const student = await signedInPage(STUDENT);
  // Every teacher starts with one classroom; with three more and one extra below that's the five allowed.
  await go(teacher.page, "/teacher/classroom");
  const first = await teacher.page.$eval("[data-classroom-list] [data-classroom-card]", (a) => new URL(a.href).pathname);
  await go(teacher.page, first);
  const rooms = [{ url: first, code: (await text(teacher.page, "[data-classroom-code]")).trim() }];
  for (const name of ["Rules B", "Rules C", "Rules D"]) rooms.push(await newClassroom(teacher.page, name));
  rooms.push(rooms.shift()); // reject from "Rules B"; the starting classroom becomes one of the three

  // Rejected from B: asking again straight away is refused with the reason.
  await ask(student.page, rooms[0].code, /Request sent/);
  await go(teacher.page, rooms[0].url);
  await submit(teacher.page, "[data-join-requests] [data-reject-request]", /Request rejected/);
  // The page already says so, before they try.
  await go(student.page, "/classroom");
  assert.equal(await student.page.$("[data-pending-requests]"), null);
  assert.match(await text(student.page, "[data-rejected-requests]"), /Rules B[\s\S]*Turned down[\s\S]*You can ask again after \d+ \w+ \d{4}, \d\d:\d\d /);
  await ask(student.page, rooms[0].code, /10 hours after the rejection/);

  // Approved into C, D and the starting classroom: three classrooms, then nothing more.
  for (const room of rooms.slice(1)) {
    await ask(student.page, room.code, /Request sent/);
    await go(teacher.page, room.url);
    await submit(teacher.page, "[data-join-requests] [data-approve-request]", /Request approved/);
  }
  const extra = await newClassroom(teacher.page, "Rules E");
  await ask(student.page, extra.code, /already in 3 classrooms/);

  // Leaving one makes room.
  const left = new URL(rooms[1].url, env.origin()).pathname.split("/").pop();
  await student.page.click(`[data-leave-classroom="${left}"] summary`);
  await submit(student.page, `[data-leave-classroom="${left}"] [data-confirm-leave]`, /You have left the classroom/);
  assert.equal(await student.page.$(`[data-enrolled-classroom="${left}"]`), null);
  assert.equal((await student.page.$$("[data-enrolled-classroom]")).length, 2);
  await go(teacher.page, rooms[1].url);
  assert.match(await text(teacher.page, "[data-classroom-members]"), /No students enrolled yet/);
  await ask(student.page, extra.code, /Request sent/);
  for (const p of [teacher.page, student.page]) assert.deepEqual(p.errors, []);
  await teacher.context.close();
  await student.context.close();
});

test("the only teacher can be deleted with everything they made, after a clear warning", async () => {
  const { context, page } = await signedInPage(ADMIN);
  await go(page, "/admin/accounts");
  await page.click("#admin-teachers-tab");
  const row = `[data-admin-teachers] [data-delete-row="${TEACHER.email}"]`;
  await page.click(row);
  const confirmation = `[data-delete-confirmation="${TEACHER.email}"]`;
  await page.waitForSelector(confirmation);
  assert.equal(await page.$eval(confirmation, (form) => form.closest("[data-admin-teachers]")), null,
    "the confirmation is portalled outside the responsive teacher list");
  assert.match(await text(page, `${confirmation} [data-no-receiver]`), /permanently deletes ALL of this teacher's classrooms/);
  await page.type(`${confirmation} input[name="confirmEmail"]`, TEACHER.email);
  // The box must be ticked first.
  assert.equal(await page.$eval(`${confirmation} [data-delete-everything]`, (box) => box.required), true);
  await page.click(`${confirmation} [data-delete-everything]`);
  await page.click(`${confirmation} button[type=submit]`);
  await page.waitForSelector("[data-delete-banner] [data-banner=ok]", { timeout: 15000 });
  assert.match(await text(page, "[data-delete-banner]"), /with all of their classrooms, lessons and files/);
  assert.equal(await page.$(`[data-teacher-row="${TEACHER.email}"]`), null);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("double-clicking Create makes one classroom; a code pasted with spaces works; expiry is in the reader's time zone", async () => {
  await env.supabase().addUser(OTHER_TEACHER);
  const teacher = await signedInPage(OTHER_TEACHER);
  await teacher.page.emulateTimezone("Asia/Karachi");
  await go(teacher.page, "/teacher/classroom/new");
  await teacher.page.type("#classroom-name", "Clicked twice");
  await teacher.page.click("[data-create-classroom] button[type=submit]", { count: 2 });
  await teacher.page.waitForSelector("[data-classroom-code]", { timeout: 15000 });
  const code = (await text(teacher.page, "[data-classroom-code]")).trim();
  await teacher.page.waitForFunction(() => /^Expires \d+ \w+ \d{4}, \d\d:\d\d GMT\+5$/.test(document.querySelector("[data-code-expiry]")?.textContent ?? ""), { timeout: 5000 });
  await go(teacher.page, "/teacher/classroom");
  const names = await teacher.page.$$eval("[data-classroom-card] h3", (all) => all.map((h) => h.textContent));
  assert.equal(names.filter((name) => name === "Clicked twice").length, 1);

  await env.supabase().addUser(NEW_STUDENT);
  const student = await signedInPage(NEW_STUDENT);
  await go(student.page, "/classroom");
  await student.page.focus("#classroom-join-code");
  // Like a paste: the browser inserts the whole text and applies maxlength.
  await student.page.evaluate((value) => document.execCommand("insertText", false, value), `  ${code.slice(0, 5)} ${code.slice(5)} `);
  await submit(student.page, "[data-join-form] button[type=submit]", /Request sent/);
  for (const p of [teacher.page, student.page]) assert.deepEqual(p.errors, []);
  await teacher.context.close();
  await student.context.close();
});
