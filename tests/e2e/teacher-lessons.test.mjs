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
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  return { context, page };
}

test("a teacher can create a private draft from My Lessons", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + "/teacher/lessons/new", { waitUntil: "load" });
  await page.waitForSelector("[data-teacher-lesson-editor]");
  await page.type("#lesson-title", "My private linked-list lesson");
  await page.type("#lesson-summary", "A draft visible only to its author.");
  await page.select("#lesson-topic", "lists");
  await page.type("#lesson-code", "#include <iostream>\nstruct Node {\n  int data;\n  Node* next;\n};\nint main() {\n  Node* head = nullptr;\n  return 0;\n}\n");
  await page.click("[data-add-checkpoint]");
  await page.type('input[name="checkpointLine"]', "7");
  await page.type('input[name="checkpointTitle"]', "First execution");
  await page.type('textarea[name="checkpointText"]', "Notice the start of main.");
  await page.type('input[name="checkpointPredict"]', "head");
  await Promise.all([
    page.waitForFunction(() => location.pathname === "/teacher", { timeout: 15000 }),
    page.click("[data-save-lesson]"),
  ]);
  await page.waitForSelector("[data-teacher-lesson]");
  lessonId = await page.$eval("[data-teacher-lesson]", (el) => el.getAttribute("data-teacher-lesson"));
  assert.ok(lessonId);
  const text = await page.$eval("[data-teacher-lesson]", (el) => el.textContent ?? "");
  assert.match(text, /My private linked-list lesson/);
  assert.match(text, /Private draft/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a second teacher cannot list or open another teacher's draft", async () => {
  assert.ok(lessonId, "the first test created the private draft");
  const { context, page } = await signedInPage(TEACHER_TWO);
  const response = await page.goto(env.origin() + "/teacher", { waitUntil: "load" });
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
  assert.equal(await page.$eval('textarea[name="checkpointText"]', (el) => el.value), "Notice the start of main.");
  await page.$eval('textarea[name="checkpointText"]', (el) => {
    el.value = "Updated checkpoint explanation.";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.$eval("#lesson-summary", (el) => {
    el.value = "Updated private summary.";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await Promise.all([
    page.waitForFunction(() => location.pathname === "/teacher", { timeout: 15000 }),
    page.click("[data-save-lesson]"),
  ]);
  await page.waitForSelector(`[data-teacher-lesson="${lessonId}"]`);
  assert.match(await page.$eval(`[data-teacher-lesson="${lessonId}"]`, (el) => el.textContent ?? ""), /Updated private summary/);
  await page.goto(env.origin() + `/teacher/lessons/${lessonId}/edit`, { waitUntil: "load" });
  assert.equal(await page.$eval('textarea[name="checkpointText"]', (el) => el.value), "Updated checkpoint explanation.");
  await page.goto(env.origin() + "/teacher/lessons/" + lessonId + "/preview", { waitUntil: "load" });
  await page.waitForSelector("[data-teacher-preview-report]", { timeout: 20000 });
  await page.waitForSelector('[data-teacher-preview-status="ready"]', { timeout: 20000 });
  assert.match(await page.$eval("[data-teacher-preview-report]", (el) => el.textContent ?? ""), /1\/1 checkpoints placed/);
  await page.waitForSelector("[data-lesson-card]");
  await page.goto(env.origin() + "/teacher", { waitUntil: "load" });
  await page.click(`[data-delete-lesson="${lessonId}"] summary`);
  await page.click(`[data-delete-lesson="${lessonId}"] button[type=submit]`);
  await page.waitForFunction(() => /Lesson draft deleted/.test(document.querySelector("[data-banner]")?.textContent ?? ""), { timeout: 15000 });
  assert.equal(await page.$(`[data-teacher-lesson="${lessonId}"]`), null);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a typed lesson starts at the program's beginning and shows each checkpoint only when the run reaches it", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.setViewport({ width: 1400, height: 900 });
  await page.goto(env.origin() + "/teacher/lessons/new", { waitUntil: "load" });
  await page.type("#lesson-title", "Typed checkpoints");
  await page.$eval("#lesson-code", (el) => { el.value = ""; });
  await page.type("#lesson-code", [
    "#include <iostream>", "using namespace std;", "", "struct Node {", "    int data;", "    Node* next;", "};", "",
    "int main() {", "    Node* head = nullptr;", "    Node* a = new Node();", "    a->data = 1;", "    a->next = nullptr;",
    "    head = a;", "    cout << head->data << endl;", "    return 0;", "}", "",
  ].join("\n"));
  for (const [line, text] of [["11", "A node is made."], ["14", "head now points at it."]]) {
    await page.click("[data-add-checkpoint]");
    const rows = await page.$$("[data-checkpoint-row]");
    await (await rows.at(-1).$('input[name="checkpointLine"]')).type(line);
    await (await rows.at(-1).$('textarea[name="checkpointText"]')).type(text);
  }
  await Promise.all([page.waitForFunction(() => location.pathname === "/teacher", { timeout: 15000 }), page.click("[data-save-lesson]")]);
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
