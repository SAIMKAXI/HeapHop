// Module 6: a teacher can execute a private draft and check each checkpoint against its trace.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, logIn, TEACHER, TEACHER_TWO } from "./harness.mjs";

const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER, TEACHER_TWO] });
let lessonId;

async function signedInPage(who) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  return { context, page };
}

/** Puts a value into a field the way typing does, without the code box's own bracket and indent help. */
const fill = (page, selector, value) => page.$eval(selector, (el, text) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}, value);
const CODE = "[data-lesson-code] textarea";
const checked = (page, state = "ok") => page.waitForSelector(`[data-lesson-check=${state}]`, { timeout: 20000 });
/** Adds a checkpoint by clicking a line number, and writes its explanation. */
async function addCheckpoint(page, line, text) {
  await page.click(`[data-code-line="${line}"]`);
  await page.waitForFunction(() => document.activeElement?.id === "checkpoint-text");
  await page.keyboard.type(text);
}

test("a teacher can create a private draft from My Lessons", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + "/teacher/lessons/new", { waitUntil: "load" });
  await page.waitForSelector("[data-teacher-lesson-editor]");
  await page.type("#lesson-title", "My private linked-list lesson");
  await page.type("#lesson-summary", "A draft visible only to its author.");
  await page.select("#lesson-topic", "lists");
  await fill(page, CODE, "#include <iostream>\nstruct Node {\n  int data;\n  Node* next;\n};\nint main() {\n  Node* head = nullptr;\n  return 0;\n}\n");
  await addCheckpoint(page, 7, "Notice the start of main.");
  await page.type("#checkpoint-title", "First execution");
  await checked(page);
  await page.select("#checkpoint-predict", "head");
  await Promise.all([
    page.waitForFunction(() => location.pathname === "/teacher/lessons", { timeout: 15000 }),
    page.click("[data-save-lesson]"),
  ]);
  await page.waitForSelector("[data-teacher-lesson]");
  lessonId = await page.$eval("[data-teacher-lesson]", (el) => el.getAttribute("data-teacher-lesson"));
  assert.ok(lessonId);
  const text = await page.$eval("[data-teacher-lesson]", (el) => el.textContent ?? "");
  assert.match(text, /My private linked-list lesson/);
  assert.match(text, /Private/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a second teacher cannot list or open another teacher's draft", async () => {
  assert.ok(lessonId, "the first test created the private draft");
  const { context, page } = await signedInPage(TEACHER_TWO);
  const response = await page.goto(env.origin() + "/teacher/lessons", { waitUntil: "load" });
  assert.equal(response?.status(), 200);
  assert.equal(await page.$("[data-teacher-lesson]"), null);
  const denied = await page.goto(env.origin() + `/teacher/lessons/${lessonId}/edit`, { waitUntil: "load" });
  assert.equal(denied?.status(), 404);
  assert.equal(await page.$("[data-teacher-lesson-editor]"), null);
  const previewDenied = await page.goto(env.origin() + "/teacher/lessons/" + lessonId + "/preview", { waitUntil: "load" });
  assert.equal(previewDenied?.status(), 404);
  assert.equal(await page.$("[data-teacher-preview-report]"), null);
  await context.close();

  // Students and admins cannot open any teacher-only lesson surface.
  for (const account of [
    { email: "student@heaphop.test", password: "Student-Pass-42", fullName: "Test Student", university: "Air University" },
    { email: "admin@heaphop.test", password: "Admin-Pass-4242", fullName: "Dev Admin", university: "Air University", role: "admin" },
  ]) {
    const denied = await signedInPage(account);
    for (const path of [
      "/teacher",
      "/teacher/lessons",
      "/teacher/materials",
      "/teacher/lessons/new",
      "/teacher/lessons/" + lessonId + "/edit",
      "/teacher/lessons/" + lessonId + "/preview",
    ]) {
      const response = await denied.page.goto(env.origin() + path, { waitUntil: "load" });
      assert.equal(response?.status(), 404, account.role ?? "student");
    }
    await denied.context.close();
  }

  // A guest is redirected to sign-in instead of receiving any teacher content.
  const guestContext = await env.browser().createBrowserContext();
  const guestPage = await guestContext.newPage();
  const guestResponse = await guestPage.goto(env.origin() + "/teacher/lessons/" + lessonId + "/preview", { waitUntil: "load" });
  assert.equal(guestResponse?.status(), 200);
  assert.match(guestPage.url(), /\/login\?next=/);
  assert.equal(await guestPage.$("[data-teacher-preview-report]"), null);
  await guestContext.close();
});

test("the owner can edit and delete their private draft", async () => {
  assert.ok(lessonId, "the first test created the private draft");
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + `/teacher/lessons/${lessonId}/edit`, { waitUntil: "load" });
  await page.waitForSelector("[data-teacher-lesson-editor]");
  await page.waitForSelector("a[data-preview-lesson]");
  assert.equal(await page.$eval("h1", (el) => el.textContent), "My private linked-list lesson");
  assert.equal(await page.$eval("#checkpoint-text", (el) => el.value), "Notice the start of main.");
  assert.equal(await page.$eval("#checkpoint-predict", (el) => el.value), "head");
  await fill(page, "#checkpoint-text", "Updated checkpoint explanation.");
  await fill(page, "#lesson-summary", "Updated private summary.");
  await Promise.all([
    page.waitForFunction(() => location.pathname === "/teacher/lessons", { timeout: 15000 }),
    page.click("[data-save-lesson]"),
  ]);
  await page.waitForSelector(`[data-teacher-lesson="${lessonId}"]`);
  assert.match(await page.$eval(`[data-teacher-lesson="${lessonId}"]`, (el) => el.textContent ?? ""), /Updated private summary/);
  await page.goto(env.origin() + `/teacher/lessons/${lessonId}/edit`, { waitUntil: "load" });
  assert.equal(await page.$eval("#checkpoint-text", (el) => el.value), "Updated checkpoint explanation.");
  await page.goto(env.origin() + "/teacher/lessons/" + lessonId + "/preview", { waitUntil: "load" });
  await page.waitForSelector("[data-teacher-preview-report]", { timeout: 20000 });
  await page.waitForSelector('[data-teacher-preview-status="ready"]', { timeout: 20000 });
  assert.match(await page.$eval("[data-teacher-preview-report]", (el) => el.textContent ?? ""), /1\/1 checkpoints placed/);
  await page.waitForSelector("[data-lesson-card]");
  await page.goto(env.origin() + "/teacher/lessons", { waitUntil: "load" });
  await page.click(`[data-teacher-lesson="${lessonId}"] [data-more-menu] > summary`);
  await page.click(`[data-delete-lesson="${lessonId}"] summary`);
  await page.click(`[data-delete-lesson="${lessonId}"] button[type=submit]`);
  await page.waitForFunction(() => /Lesson deleted/.test(document.querySelector("[data-banner]")?.textContent ?? ""), { timeout: 15000 });
  assert.equal(await page.$(`[data-teacher-lesson="${lessonId}"]`), null);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a typed lesson starts at the program's beginning and shows each checkpoint only when the run reaches it", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.setViewport({ width: 1400, height: 900 });
  await page.goto(env.origin() + "/teacher/lessons/new", { waitUntil: "load" });
  await page.type("#lesson-title", "Typed checkpoints");
  await fill(page, CODE, [
    "#include <iostream>", "using namespace std;", "", "struct Node {", "    int data;", "    Node* next;", "};", "",
    "int main() {", "    Node* head = nullptr;", "    Node* a = new Node();", "    a->data = 1;", "    a->next = nullptr;",
    "    head = a;", "    cout << head->data << endl;", "    return 0;", "}", "",
  ].join("\n"));
  // Added last to first: the run puts them in order.
  for (const [line, text] of [[14, "head now points at it."], [11, "A node is made."]]) await addCheckpoint(page, line, text);
  await checked(page);
  assert.equal(await page.$eval("[data-checkpoint-editor] h2", (el) => el.textContent), "Checkpoint 1 of 2");
  await Promise.all([page.waitForFunction(() => location.pathname === "/teacher/lessons", { timeout: 15000 }), page.click("[data-save-lesson]")]);
  const id = await page.$eval("[data-teacher-lesson]", (el) => el.getAttribute("data-teacher-lesson"));
  await page.goto(env.origin() + `/teacher/lessons/${id}/preview`, { waitUntil: "load" });
  await page.waitForSelector("[data-lesson-card]", { timeout: 20000 });
  const card = () => page.$eval("[data-lesson-card]", (el) => el.textContent ?? "");

  // The run sits at its first step, with an introduction instead of checkpoint 1.
  assert.ok(await page.$("[data-lesson-intro]"), "the lesson opens on its introduction");
  assert.doesNotMatch(await card(), /A node is made/);
  assert.match(await card(), /0 \/ 2/);

  // Start runs to checkpoint 1.
  await page.click("[data-lesson-next]");
  await page.waitForFunction(() => /A node is made/.test(document.querySelector("[data-lesson-card]")?.textContent ?? ""), { timeout: 15000 });
  assert.match(await card(), /1 \/ 2/);

  // Stepping back by hand before line 11 brings the introduction back.
  await page.click('button[aria-label="Go to first step"]');
  await page.waitForSelector("[data-lesson-intro]");
  assert.doesNotMatch(await card(), /A node is made/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("unsaved lesson changes survive a preview, and leaving with them asks first", async () => {
  const lesson = await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Unsaved work" });
  const { context, page } = await signedInPage(TEACHER);
  const dialogs = [];
  let answer = "dismiss";
  page.on("dialog", (dialog) => { dialogs.push(dialog.type()); void dialog[answer](); });
  const edit = `/teacher/lessons/${lesson.id}/edit`;
  const path = () => page.evaluate(() => location.pathname);

  // Untouched: Preview draft is a plain link and nothing asks.
  await page.goto(env.origin() + edit, { waitUntil: "load" });
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("a[data-preview-lesson]")]);
  assert.equal(await path(), `/teacher/lessons/${lesson.id}/preview`);

  // Edited: the same button saves first.
  await page.goto(env.origin() + edit, { waitUntil: "load" });
  await page.click("[data-lesson-details] summary");
  await page.focus("#lesson-title");
  await page.keyboard.press("End");
  await page.keyboard.type(" kept");
  await page.waitForSelector("button[data-preview-lesson]");
  await page.click("button[data-preview-lesson]");
  await page.waitForSelector("[data-teacher-preview-report]", { timeout: 20000 });
  assert.match(await page.$eval("[data-teacher-preview-report]", (el) => el.textContent ?? ""), /Unsaved work kept/);
  assert.deepEqual(dialogs, [], "saving does not ask");

  // Back in the editor, leaving by a link or by Back asks; staying keeps the change.
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("button[data-back]")]);
  await page.waitForSelector("[data-teacher-lesson-editor]");
  await page.click("[data-lesson-details] summary");
  await page.type("#lesson-summary", "Half-written");
  await page.click("[data-back-to-lessons]");
  await page.waitForFunction(() => true);
  await page.evaluate(() => history.back());
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.deepEqual(dialogs, ["beforeunload", "beforeunload"]);
  assert.equal(await path(), edit);
  assert.equal(await page.$eval("#lesson-summary", (el) => el.value), "Half-written");

  // Choosing to leave leaves.
  answer = "accept";
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-back-to-lessons]")]);
  assert.equal(await path(), "/teacher/lessons");
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a refused save keeps the chosen topic, every time", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + "/teacher/lessons/new", { waitUntil: "load" });
  await page.type("#lesson-title", "Topic stays");
  await addCheckpoint(page, 4, "There is no line 900.");
  await fill(page, "#checkpoint-line", "900");
  const refused = async (topic) => {
    await page.click("[data-save-lesson]");
    await page.waitForFunction(() => document.querySelector("[data-save-lesson]")?.disabled, { timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector("[data-save-lesson]")?.disabled
      && /valid 1-based line/.test(document.querySelector("[data-checkpoint-editor] [role=alert]")?.textContent ?? ""), { timeout: 15000 });
    assert.equal(await page.$eval("#lesson-topic", (el) => el.value), topic);
  };
  await page.select("#lesson-topic", "stacks");
  await refused("stacks");
  await refused("stacks");
  await page.select("#lesson-topic", "graphs");
  await refused("graphs");
  await fill(page, "#checkpoint-line", "4");
  await Promise.all([page.waitForFunction(() => location.pathname === "/teacher/lessons", { timeout: 15000 }), page.click("[data-save-lesson]")]);
  await page.waitForSelector("[data-teacher-lesson]");
  assert.match(await page.$eval("[data-teacher-lesson]", (el) => el.textContent ?? ""), /Topic stays[\s\S]*Graphs/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("the editor checks the program as it is written, and checkpoints stay on their lines", async () => {
  const code = ["struct Node { int data; Node* next; };", "int main() {", "  Node* head = nullptr;", "  for (int i = 0; i < 3; i++) {",
    "    Node* n = new Node();", "    n->next = head;", "    head = n;", "  }", "  return 0;", "}"].join("\n");
  const lesson = await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "Live check", code });
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + `/teacher/lessons/${lesson.id}/edit`, { waitUntil: "load" });
  await checked(page);
  await page.waitForSelector("[data-no-checkpoints]");
  assert.equal(await page.$("[data-unsaved]"), null, "checking changes nothing");
  const text = (selector) => page.$eval(selector, (el) => el.textContent ?? "");
  const heading = () => text("[data-checkpoint-editor] h2");
  const marks = () => page.$$eval("[data-has-checkpoint]", (all) => all.map((b) => `${b.dataset.codeLine}:${b.dataset.hasCheckpoint}`).join(" "));

  // A line in a loop says how often it runs and which pointers can be asked about.
  await addCheckpoint(page, 7, "head moves to the new node.");
  assert.equal(await text("[data-line-runs]"), "of 3");
  assert.deepEqual(await page.$$eval("#checkpoint-predict option", (all) => all.map((o) => o.value)), ["", "head", "n"]);
  await fill(page, "#checkpoint-occurrence", "4");
  assert.match(await text("[data-checkpoint-problem]"), /only 3 times/);
  await checked(page, "problem");
  await fill(page, "#checkpoint-occurrence", "2");
  await checked(page);

  // The same line again, at its first run, goes before it; clicking the number shows one, then the other.
  await page.click("[data-add-checkpoint]");
  await page.waitForFunction(() => document.querySelector("#checkpoint-text")?.value === "" && document.activeElement?.id === "checkpoint-text");
  await page.keyboard.type("The first time round.");
  assert.equal(await heading(), "Checkpoint 1 of 2");
  await page.click('[data-code-line="7"]');
  assert.equal(await heading(), "Checkpoint 2 of 2");
  await addCheckpoint(page, 3, "An empty list.");
  assert.equal(await marks(), "3:1 7:2");

  // Lines typed above move the checkpoints down with their code; a mistake is reported at its line.
  await fill(page, CODE, "// one\n// two\n" + code);
  assert.equal(await marks(), "5:1 9:2");
  await checked(page);
  await fill(page, CODE, "// one\n// two\n" + code.replace("return 0;", "return 0"));
  await checked(page, "problem");
  assert.match(await text("[data-lesson-check]"), /line 1[12]/i);

  // The code box can be left by keyboard.
  await page.focus(CODE);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  assert.equal(await page.$eval(CODE, (el) => el === document.activeElement), false, "Tab moves on after Escape");

  // A checkpoint without an explanation is shown instead of saved.
  await fill(page, CODE, "// one\n// two\n" + code);
  await page.click('[data-code-line="11"]');
  await page.click("[data-save-lesson]");
  await page.waitForSelector("[data-checkpoint-editor] [role=alert]");
  assert.equal(new URL(page.url()).pathname, `/teacher/lessons/${lesson.id}/edit`);
  await page.click("[data-remove-checkpoint]");
  await Promise.all([page.waitForFunction(() => location.pathname === "/teacher/lessons", { timeout: 15000 }), page.click("[data-save-lesson]")]);
  await page.goto(env.origin() + `/teacher/lessons/${lesson.id}/preview`, { waitUntil: "load" });
  await page.waitForSelector('[data-teacher-preview-status="ready"]', { timeout: 20000 });
  assert.match(await text("[data-teacher-preview-report]"), /3\/3 checkpoints placed/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("on a phone, a lesson's text has most of the width and its menus stay on the screen", async () => {
  await env.supabase().addLesson({ teacherEmail: TEACHER.email, title: "A lesson with a fairly long title for a phone", summary: "Its summary should not be squeezed." });
  const { context, page } = await signedInPage(TEACHER);
  await page.setViewport({ width: 375, height: 800 });
  await page.goto(env.origin() + "/teacher/lessons", { waitUntil: "load" });
  const { row, text } = await page.$eval("[data-teacher-lesson]", (el) => ({ row: el.clientWidth, text: el.querySelector("h2").closest(".min-w-0").clientWidth }));
  assert.ok(text >= row * 0.65, `the text is ${text}px wide in a ${row}px row`);
  for (const menu of ["[data-share-menu]", "[data-more-menu]"]) {
    await page.click(`${menu} > summary`);
    if (menu === "[data-more-menu]") await page.click("[data-delete-lesson] summary");
    const box = await page.$eval(`${menu} > div`, (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; });
    assert.ok(box.left >= 0 && box.right <= 375, `${menu} ${JSON.stringify(box)}`);
    // Scrolled to the end, the whole menu is above the bar at the bottom.
    const [end, bar] = await page.evaluate((m) => { scrollTo(0, document.documentElement.scrollHeight); return [document.querySelector(`${m} > div`).getBoundingClientRect().bottom, document.querySelector("[data-teacher-bottom-nav]").getBoundingClientRect().top]; }, menu);
    assert.ok(end <= bar, `${menu} ends at ${end}, the bar starts at ${bar}`);
    await page.evaluate(() => scrollTo(0, 0));
    await page.click("h1");
  }
  // No teacher page is wider than the phone.
  for (const path of ["/teacher", "/teacher/lessons", "/teacher/materials", "/teacher/classroom", "/teacher/lessons/new", "/teacher/materials/new"]) {
    await page.goto(env.origin() + path, { waitUntil: "load" });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} fits the screen`);
  }
  await context.close();
});
