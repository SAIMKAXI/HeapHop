// Module 3: a teacher may enter only the private workspace associated with their account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, logIn, STUDENT, ADMIN, TEACHER } from "./harness.mjs";

const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER] });

async function signedInPage(who) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") page.errors.push(message.text()); });
  return { context, page };
}

test("an active teacher can open the private workspace and sees Home with a sidebar to every part", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const response = await page.goto(env.origin() + "/teacher", { waitUntil: "load" });
  assert.equal(response?.status(), 200);
  await page.waitForSelector("[data-teacher-workspace]");
  assert.match(await page.$eval("h1", (el) => el.textContent ?? ""), /Welcome, Test/);
  assert.match(await page.$eval("[data-waiting-summary]", (el) => el.textContent ?? ""), /No one is waiting/);
  assert.match(await page.$eval("[data-no-lessons]", (el) => el.textContent ?? ""), /No lessons yet/);
  assert.equal((await page.$$("[data-home-classroom]")).length, 1);
  // The sidebar on a wide screen and the bar at the bottom of a phone reach the same places.
  for (const [width, item, hidden] of [[1280, "teacher-nav-item", "[data-teacher-bottom-nav]"], [390, "bottom-nav-item", "[data-teacher-sidebar]"]]) {
    await page.setViewport({ width, height: 800 });
    assert.deepEqual(await page.$$eval(`[data-${item}]`, (items, name) => items.map((a) => a.getAttribute(`data-${name}`)), item), ["home", "lessons", "files", "classrooms"]);
    assert.equal(await page.$eval(`[data-${item}][aria-current=page]`, (a, name) => a.getAttribute(`data-${name}`), item), "home");
    assert.ok(await page.$eval(`[data-${item}]`, (a) => a.getBoundingClientRect().height >= 40), `the links show at ${width}px`);
    assert.equal(await page.$eval(hidden, (el) => getComputedStyle(el).display), "none", `only one navigation at ${width}px`);
  }

  await page.click("[data-profile-button]");
  await page.waitForSelector("[data-account-link]");
  assert.equal(await page.$("[role=menu] a[href='/teacher']"), null, "the workspace is linked once, in the header");
  assert.equal(await page.$("[data-admin-link]"), null);

  const learnResponse = await page.goto(env.origin() + "/learn", { waitUntil: "load" });
  assert.equal(learnResponse?.status(), 200);
  assert.equal(await page.$$eval("header a[href='/teacher']", (all) => all.filter((a) => a.checkVisibility()).length), 0, "on a phone it is in the menu");
  await page.setViewport({ width: 1280, height: 800 });
  assert.deepEqual(await page.$$eval("header a[href='/teacher']", (all) => all.filter((a) => a.checkVisibility()).map((a) => a.textContent)), ["Workspace"]);
  await page.waitForSelector("[data-teaching-library]");
  assert.equal(await page.$eval("[data-teaching-library] h2", (el) => el.textContent), "My teaching materials");
  assert.match(await page.$eval("[data-teaching-library]", (el) => el.textContent ?? ""), /Upload your first file/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("the library is searched and filtered on the page, and a lesson can be duplicated", async () => {
  for (const [title, summary] of [["Walk a list", "Follow next"], ["AVL rotation", "Balance a tree"]]) await env.supabase().addLesson({ teacherEmail: TEACHER.email, title, summary });
  const { context, page } = await signedInPage(TEACHER);
  const titles = () => page.$$eval("[data-teacher-lesson] h2", (all) => all.map((h) => h.textContent).sort());
  await page.goto(env.origin() + "/teacher/lessons", { waitUntil: "load" });
  assert.deepEqual(await titles(), ["AVL rotation", "Walk a list"]);
  await page.type("[data-library-search]", "TREE");
  assert.deepEqual(await titles(), ["AVL rotation"]);
  await page.type("[data-library-search]", " nothing");
  await page.waitForSelector("[data-library-empty]");
  await page.click("[data-library-empty] button");
  assert.equal((await titles()).length, 2);
  await page.click("[aria-label=Sharing] button:nth-child(2)");
  assert.deepEqual(await titles(), [], "nothing is shared yet");
  await page.click("[aria-label=Sharing] button:nth-child(1)");

  await page.type("[data-library-search]", "walk");
  await page.click("[data-more-menu] summary");
  await page.click("[data-duplicate-lesson]");
  await page.waitForSelector("[data-teacher-lesson-editor]", { timeout: 15000 });
  assert.equal(await page.$eval("#lesson-title", (el) => el.value), "Copy of Walk a list");
  assert.equal(await page.$eval("#lesson-summary", (el) => el.value), "Follow next");
  await page.goto(env.origin() + "/teacher/lessons", { waitUntil: "load" });
  assert.deepEqual(await titles(), ["AVL rotation", "Copy of Walk a list", "Walk a list"]);
  assert.deepEqual(page.errors, []);
  await context.close();
});

for (const [label, account] of [["student", STUDENT], ["admin", ADMIN]]) {
  test(`${label === "admin" ? "an admin" : "a student"} cannot open the teacher workspace`, async () => {
    const { context, page } = await signedInPage(account);
    const response = await page.goto(env.origin() + "/teacher", { waitUntil: "load" });
    assert.equal(response?.status(), 404);
    assert.equal(await page.$("[data-teacher-workspace]"), null);
    // This expected 404 is also reported as a browser resource error; the status is the assertion.
    await context.close();
  });
}
