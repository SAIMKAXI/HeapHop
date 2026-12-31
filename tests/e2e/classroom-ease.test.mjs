// The everyday classroom paths for a teacher with many students: getting to the workspace,
// approving several at once without the page moving, sharing from the workspace, being warned
// about a lesson that doesn't run, editing a file's details, and join links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, logIn, STUDENT, TEACHER } from "./harness.mjs";

const CLASS = Array.from({ length: 14 }, (_, i) => ({ ...STUDENT, email: `class-${i}@heaphop.test`, fullName: `Class Student ${i + 1}` }));
const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER, ...CLASS] });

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
const text = (page, selector) => page.$eval(selector, (el) => el.textContent ?? "");
const says = (page, pattern) => page.waitForFunction((source) => new RegExp(source, "i").test(document.querySelector("[data-in-place-notice]")?.textContent ?? ""), { timeout: 20000 }, pattern.source);
const room = async (page) => {
  await go(page, "/teacher/classroom");
  return page.$eval("[data-classroom-list] [data-classroom-card]", (a) => new URL(a.href).pathname);
};

test("after login a teacher lands on the workspace and a student on Learn; both have their own link in the menu", async () => {
  for (const [who, home, href, label] of [[TEACHER, "/teacher", "/teacher", "Home"], [STUDENT, "/learn", "/classroom", "Classroom"]]) {
    const context = await env.browser().createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await go(page, "/login");
    await page.type("#f-email", who.email);
    await page.type("#f-password", who.password);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-login-form] button[type=submit]")]);
    assert.equal(new URL(page.url()).pathname, home);
    await go(page, "/about");
    await page.click("[data-menu-button]");
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click(`nav[aria-label='Site menu'] a[href='${href}']`)]);
    assert.equal(new URL(page.url()).pathname, href);
    await page.setViewport({ width: 1280, height: 800 });
    assert.equal(await text(page, who === TEACHER ? "[data-nav-item][aria-current=page]" : "nav[aria-label='Site'] [aria-current=page]"), label);
    await context.close();
  }
  // A page that was asked for still wins.
  const context = await env.browser().createBrowserContext();
  const page = await context.newPage();
  await go(page, "/editor");
  await page.type("#f-email", TEACHER.email);
  await page.type("#f-password", TEACHER.password);
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-login-form] button[type=submit]")]);
  assert.equal(new URL(page.url()).pathname, "/editor");
  await context.close();
});

test("the join link fills in the code after login, and the teacher approves a class without the page moving", async () => {
  await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Shown last" });
  const teacher = await signedInPage(TEACHER);
  const url = await room(teacher.page);
  await teacher.context.overridePermissions(env.origin(), ["clipboard-read", "clipboard-sanitized-write"]);
  await go(teacher.page, url);
  await teacher.page.bringToFront(); // copying needs the focused tab
  const code = (await text(teacher.page, "[data-classroom-code]")).trim();
  await teacher.page.click("[data-copy-code]");
  await teacher.page.waitForFunction(() => /Code copied/.test(document.querySelector("[data-copy-code]")?.textContent ?? ""));
  assert.equal(await teacher.page.evaluate(() => navigator.clipboard.readText()), code);
  await teacher.page.click("[data-copy-link]");
  await teacher.page.waitForFunction(() => /Link copied/.test(document.querySelector("[data-copy-link]")?.textContent ?? ""));
  const link = await teacher.page.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, `${env.origin()}/classroom?code=${code}`);

  // Signed out, the link goes through login and keeps the code; nothing is sent until they press the button.
  await env.supabase().resetLimits();
  for (const [i, who] of CLASS.entries()) {
    const context = await env.browser().createBrowserContext();
    const page = await context.newPage();
    if (i > 0) { await logIn(context, env.origin(), who); await page.goto(link, { waitUntil: "load" }); }
    else {
      await page.goto(link, { waitUntil: "load" });
      await page.type("#f-email", who.email);
      await page.type("#f-password", who.password);
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-login-form] button[type=submit]")]);
      await page.waitForSelector("[data-join-link-hint]", { timeout: 15000 });
      assert.equal(await page.$("[data-pending-requests]"), null);
    }
    assert.equal(await page.$eval("#classroom-join-code", (el) => el.value), code);
    await page.click("[data-join-form] button[type=submit]");
    await page.waitForSelector("[data-pending-requests]", { timeout: 15000 });
    await context.close();
    if (i % 5 === 4) await env.supabase().resetLimits();
  }

  // The number waiting shows on every teacher page.
  for (const path of ["/teacher", "/teacher/lessons", "/teacher/materials", "/teacher/classroom", "/teacher/classroom/new", "/teacher/lessons/new", "/teacher/materials/new", url]) {
    await go(teacher.page, path);
    assert.match(await text(teacher.page, "[data-nav-pending]"), /^14/, path);
  }

  // Home lists the first of them, oldest first, and approves from there.
  await go(teacher.page, "/teacher");
  assert.match(await text(teacher.page, "[data-waiting-summary]"), /^14 students are waiting/);
  assert.equal((await teacher.page.$$("[data-home-waiting] [data-join-request]")).length, 8);
  assert.match(await text(teacher.page, "[data-more-waiting]"), /^6 more students waiting/);
  await go(teacher.page, url);

  // Requests, students and shared items come before the settings.
  const order = await teacher.page.$$eval("main section", (all) => all.map((s) => ["classroomCodeCard", "joinRequests", "classroomMembers", "shareList", "classroomSettings"].find((k) => k in s.dataset)));
  assert.deepEqual(order, ["classroomCodeCard", "joinRequests", "classroomMembers", "shareList", "shareList", "classroomSettings"]);

  // Approving one far down the list leaves the page where it is.
  await teacher.page.setViewport({ width: 390, height: 700 });
  const rows = await teacher.page.$$("[data-join-request]");
  await rows[10].evaluate((el) => el.scrollIntoView({ block: "center" }));
  const scrolled = () => teacher.page.evaluate(() => window.scrollY);
  const before = await scrolled();
  assert.ok(before > 300);
  await (await rows[10].$("[data-approve-request]")).evaluate((el) => el.click());
  await says(teacher.page, /Request approved/);
  await teacher.page.waitForFunction(() => document.querySelectorAll("[data-join-request]").length === 13);
  assert.ok(Math.abs(await scrolled() - before) < 5, `the page moved from ${before} to ${await scrolled()}`);
  assert.match(await text(teacher.page, "[data-nav-pending]"), /^13/);

  // Tick everyone, leave one out, approve the rest together.
  assert.equal(await teacher.page.$("[data-approve-selected]"), null, "nothing to approve until someone is ticked");
  await teacher.page.click("[data-tick-all]");
  const last = (await teacher.page.$$("[data-join-request]")).at(-1);
  await (await last.$("[data-tick-request]")).click();
  assert.match(await text(teacher.page, "[data-approve-selected]"), /Approve 12 selected/);
  await teacher.page.click("[data-approve-selected]");
  await says(teacher.page, /12 students approved/);
  await teacher.page.waitForFunction(() => document.querySelectorAll("[data-join-request]").length === 1);
  assert.equal((await teacher.page.$$("[data-classroom-member]")).length, 13);
  assert.deepEqual(teacher.page.errors, []);
  await teacher.context.close();
});

test("a lesson is shared from the Lessons page, which names the classrooms; one that doesn't run warns first", async () => {
  const good = await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Works" });
  const broken = await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Broken", code: "int main() { int x = ; return 0; }" });
  const { context, page } = await signedInPage(TEACHER);
  const row = (id) => `[data-teacher-lesson="${id}"]`;
  await go(page, "/teacher/lessons");
  await page.click(`${row(good.id)} [data-share-menu] summary`);
  await page.click(`${row(good.id)} [data-toggle-sharing]`);
  await says(page, /^Shared\. Students in that classroom can open it/);
  assert.match(await text(page, `${row(good.id)} [data-shared-with]`), /^Shared with My Classroom$/);
  // The menu closes on a click elsewhere.
  await page.click("h1");
  assert.equal(await page.$eval(`${row(good.id)} [data-share-menu]`, (el) => el.open), false);

  await page.click(`${row(broken.id)} [data-share-menu] summary`);
  await page.click(`${row(broken.id)} [data-toggle-sharing]`);
  await page.waitForSelector(`${row(broken.id)} [data-share-problems]`, { timeout: 20000 });
  assert.match(await text(page, `${row(broken.id)} [data-share-problems]`), /does not run/);
  assert.equal(await text(page, `${row(broken.id)} [data-shared-with]`), "Private", "not shared yet");
  await page.click(`${row(broken.id)} [data-share-anyway]`);
  await page.waitForFunction((r) => /Shared with/.test(document.querySelector(`${r} [data-shared-with]`)?.textContent ?? ""), { timeout: 15000 }, row(broken.id));

  // On a small tablet the preview's header has room for its Back button and every link.
  await page.setViewport({ width: 640, height: 800 });
  await go(page, `/teacher/lessons/${good.id}/preview`);
  await page.waitForSelector("header [data-back]", { timeout: 20000 });
  const [logo, nav] = await page.evaluate(() => [document.querySelector("header [data-home-link]").getBoundingClientRect().right, document.querySelector("nav[aria-label='Site']").getBoundingClientRect().left]);
  assert.ok(logo <= nav, `the logo ends at ${logo} and the links start at ${nav}`);

  // Editing a shared lesson says who sees the change.
  await go(page, `/teacher/lessons/${good.id}/edit`);
  assert.match(await text(page, "[data-lesson-audience]"), /Students in My Classroom can open this lesson\. They see your changes as soon as you save/);
  assert.doesNotMatch(await text(page, "main"), /private/i);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a file's title, description and Learn module can be edited without uploading it again", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "hh-")), "week1.cpp");
  writeFileSync(file, "int main() { return 0; }\n");
  await go(page, "/teacher/materials/new");
  await page.type("#material-title", "Wek 1");
  await (await page.$("#material-file")).uploadFile(file);
  await page.click("[data-teacher-material-form] button[type=submit]");
  await page.waitForSelector("[data-teacher-material]", { timeout: 20000 });

  await page.click("[data-more-menu] > summary");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-edit-material]")]);
  assert.equal(await page.$eval("#material-title", (el) => el.value), "Wek 1");
  await page.$eval("#material-title", (el) => el.select());
  await page.type("#material-title", "Week 1");
  await page.type("#material-description", "Read first.");
  await page.select("#material-topic", "stacks");
  await page.click("[data-material-edit-form] button[type=submit]");
  await page.waitForFunction(() => /File details saved/.test(document.querySelector("[data-banner]")?.textContent ?? ""), { timeout: 15000 });
  assert.match(await text(page, "[data-teacher-material]"), /Week 1[\s\S]*week1\.cpp[\s\S]*Read first\./);
  await page.click("[data-more-menu] > summary");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-edit-material]")]);
  assert.equal(await page.$eval("#material-topic", (el) => el.value), "stacks");
  assert.deepEqual(page.errors, []);
  await context.close();
});
