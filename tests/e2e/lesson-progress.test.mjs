// A student opens and finishes a shared lesson; the teacher sees who is where, by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { logIn, setupBrowser, STUDENT, TEACHER } from "./harness.mjs";

const CLASS = ["Ayesha Noor", "Bilal Khan", "Hina Shah"].map((fullName, i) => ({ ...STUDENT, email: `progress-${i}@heaphop.test`, fullName }));
const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER, ...CLASS] });
const CODE = "int main() {\n    int a = 1;\n    int b = 2;\n    int c = 3;\n    return 0;\n}\n";

/** Calls the fake database as this user, to set the class up without clicking through it. */
async function as(who) {
  const post = (path, body, token) => fetch(env.supabase().origin + path, {
    method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  }).then(async (r) => { const t = await r.text(); assert.ok(r.ok, `${path}: ${t}`); return t ? JSON.parse(t) : null; });
  const { access_token, user } = await post("/auth/v1/token?grant_type=password", { email: who.email, password: who.password });
  return { id: user.id, rpc: (name, args = {}) => post(`/rest/v1/rpc/${name}`, args, access_token) };
}
async function pageFor(who, path, viewport = { width: 1280, height: 800 }) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
  await page.setViewport(viewport);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  await page.goto(env.origin() + path, { waitUntil: "load" });
  return { context, page };
}

test("the teacher sees who finished, who only opened and who hasn't opened a shared lesson", async () => {
  const teacher = await as(TEACHER);
  const [room] = await teacher.rpc("teacher_classrooms_overview");
  const students = await Promise.all(CLASS.map(as));
  for (const s of students) {
    await s.rpc("join_teacher_classroom", { p_join_code: room.join_code });
    await teacher.rpc("decide_classroom_join_request", { p_classroom_id: room.classroom_id, p_student_id: s.id, p_approve: true });
  }
  const lesson = await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Three numbers", code: CODE, checkpoints: [{ line: 2, text: "The first." }, { line: 3, text: "The second." }] });
  await teacher.rpc("set_classroom_lesson_share", { p_lesson_id: lesson.id, p_classroom_id: room.classroom_id, p_shared: true });

  // Ayesha goes through every checkpoint; Bilal only opens it.
  const ayesha = await pageFor(CLASS[0], `/classroom/lessons/${lesson.id}`);
  for (const [label, text] of [["Start", "The first."], ["Next", "The second."]]) {
    await ayesha.page.waitForFunction((l) => { const b = document.querySelector("[data-lesson-next]"); return b?.textContent === l && !b.disabled; }, { timeout: 15000 }, label);
    if (label === "Next") assert.equal((await teacher.rpc("classroom_lesson_progress", { p_classroom_id: room.classroom_id }))[0].finished_at, null, "not finished before the last checkpoint");
    await ayesha.page.click("[data-lesson-next]");
    await ayesha.page.waitForFunction((t) => document.querySelector("[data-lesson-text]")?.textContent === t, { timeout: 15000 }, text);
  }
  const bilal = await pageFor(CLASS[1], `/classroom/lessons/${lesson.id}`);
  await bilal.page.waitForSelector("[data-lesson-next]");
  await Promise.all([ayesha, bilal].map(({ page }) => page.waitForNetworkIdle()));

  for (const [{ page }, state] of [[ayesha, "finished"], [bilal, "opened"]]) {
    await page.goto(env.origin() + "/classroom", { waitUntil: "load" });
    assert.equal(await page.$eval("[data-own-progress]", (e) => e.dataset.ownProgress), state);
    assert.deepEqual(page.errors, []);
  }

  const { page, context } = await pageFor(TEACHER, `/teacher/classroom/${room.classroom_id}`);
  assert.deepEqual((await page.$$eval("[data-finished-count]", (l) => l.map((e) => e.textContent))).sort(), ["Finished 0 of 1 lesson", "Finished 0 of 1 lesson", "Finished 1 of 1 lesson"]);
  await page.evaluate(() => [...document.querySelectorAll("[role=tab]")].find((t) => /Lessons and files/.test(t.textContent)).click());
  const summary = await page.waitForSelector("[data-lesson-standings] summary", { visible: true });
  assert.match(await summary.evaluate((e) => e.textContent), /1 of 3 finished · 1 opened · 1 not opened/);
  await summary.click();
  const names = await page.$$eval("[data-standing]", (l) => Object.fromEntries(l.map((e) => [e.dataset.standing, [...e.querySelectorAll("li")].map((x) => x.textContent)])));
  assert.deepEqual(names, { unopened: ["Hina Shah"], opened: ["Bilal Khan"], finished: ["Ayesha Noor"] });
  assert.deepEqual(page.errors, []);
  await Promise.all([ayesha.context, bilal.context, context].map((c) => c.close()));
});
