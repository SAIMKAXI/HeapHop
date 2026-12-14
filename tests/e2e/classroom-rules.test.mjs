// Classroom rules seen by people: the wait after a rejection, the three-classroom limit for
// students, and deleting the only teacher with everything they made. The database rules are
// tested in supabase/tests/module-13-local-assertions.sql; here the fake imitates them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, setupBrowser, logIn, STUDENT, TEACHER } from "./harness.mjs";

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
  await go(page, "/teacher/classroom");
  await page.type("#classroom-name", name);
  await submit(page, "[data-create-classroom] button[type=submit]", /Classroom created/);
  return { url: new URL(page.url()).pathname, code: (await text(page, "[data-classroom-code]")).trim() };
}
async function ask(page, code, expect) {
  await go(page, "/classroom");
  await page.type("#classroom-join-code", code);
  await submit(page, "[data-student-classroom] form button[type=submit]", expect);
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
  await ask(student.page, rooms[0].code, /10 hours after the rejection/);

  // Approved into C, D and the starting classroom: three classrooms, then nothing more.
  for (const room of rooms.slice(1)) {
    await ask(student.page, room.code, /Request sent/);
    await go(teacher.page, room.url);
    await submit(teacher.page, "[data-join-requests] [data-approve-request]", /Request approved/);
  }
  const extra = await newClassroom(teacher.page, "Rules E");
  await ask(student.page, extra.code, /already in 3 classrooms/);
  for (const p of [teacher.page, student.page]) assert.deepEqual(p.errors, []);
  await teacher.context.close();
  await student.context.close();
});

test("the only teacher can be deleted with everything they made, after a clear warning", async () => {
  const { context, page } = await signedInPage(ADMIN);
  await go(page, "/admin");
  const row = `[data-admin-teachers] [data-delete-row="${TEACHER.email}"]`;
  await page.click(`${row} summary`);
  assert.match(await text(page, `${row} [data-no-receiver]`), /permanently deletes ALL of this teacher's classrooms/);
  await page.type(`${row} input[name="confirmEmail"]`, TEACHER.email);
  // The box must be ticked first.
  assert.equal(await page.$eval(`${row} [data-delete-everything]`, (box) => box.required), true);
  await page.click(`${row} [data-delete-everything]`);
  await page.click(`${row} button[type=submit]`);
  await page.waitForSelector("[data-delete-banner] [data-banner=ok]", { timeout: 15000 });
  assert.match(await text(page, "[data-delete-banner]"), /with all of their classrooms, lessons and files/);
  assert.equal(await page.$(`[data-teacher-row="${TEACHER.email}"]`), null);
  assert.deepEqual(page.errors, []);
  await context.close();
});
