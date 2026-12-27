// Module 9: private uploads are available only in the owner's teacher workspace.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, logIn, TEACHER, STUDENT, ADMIN } from "./harness.mjs";

const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER] });

async function signedInPage(who) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  return { context, page };
}

test("an active teacher can open the private material upload form with only supported file types", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const response = await page.goto(env.origin() + "/teacher/materials/new", { waitUntil: "load" });
  assert.equal(response?.status(), 200);
  await page.waitForSelector("[data-teacher-material-form]");
  assert.equal(await page.$eval("#material-file", (el) => el.getAttribute("accept")),
    ".pdf,.docx,.cpp,.cc,.cxx,.h,.hpp");
  assert.match(await page.$eval("main", (el) => el.textContent ?? ""), /private until you share/i);
  assert.equal(await page.$eval("#material-topic", (el) => el.name), "topicSlug");
  assert.equal(await page.$eval("#material-topic", (select) => select.options.length), 10);
  assert.match(await page.$eval("main", (el) => el.textContent ?? ""), /10 MiB per file/i);
  assert.match(await page.$eval("[data-storage-used]", (el) => el.textContent ?? ""), /^1 KB$|^0/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

for (const [label, account] of [["student", STUDENT], ["admin", ADMIN]]) {
  test(label + " accounts cannot open the teacher material upload page", async () => {
    const { context, page } = await signedInPage(account);
    const response = await page.goto(env.origin() + "/teacher/materials/new", { waitUntil: "load" });
    assert.equal(response?.status(), 404);
    assert.equal(await page.$("[data-teacher-material-form]"), null);
    await context.close();
  });
}

test("a teacher uploads a private .cpp file and deletes it: it leaves the list and storage", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + "/teacher/materials/new", { waitUntil: "load" });
  await page.type("#material-title", "Private stack example");
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click("#material-file")]);
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "hh-")), "stack.cpp");
  writeFileSync(file, "#include <iostream>\nint main() { return 0; }\n");
  await chooser.accept([file]);
  await page.click("[data-teacher-material-form] button[type=submit]");
  await page.waitForFunction(() => location.pathname === "/teacher/materials" && document.querySelector("[data-teacher-material]"), { timeout: 20000 });
  const row = await page.$("[data-teacher-material]");
  assert.ok(row, "the uploaded file is listed");
  assert.match(await row.evaluate((el) => el.textContent ?? ""), /Private stack example[\s\S]*Private/);
  const before = await (await fetch(env.supabase().origin + "/__test/storage")).json();
  assert.equal(before.objects.length, 1);

  await page.click("[data-teacher-material] [data-more-menu] > summary");
  await page.click("[data-teacher-material] [data-delete-material-confirm] summary");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-teacher-material] [data-delete-material]")]);
  assert.equal(await page.$("[data-teacher-material]"), null, "the file is gone from the list");
  const after = await (await fetch(env.supabase().origin + "/__test/storage")).json();
  assert.deepEqual(after.objects, [], "the stored file is removed too");
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("files over 10 MiB are refused before anything is sent, with a clear message", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + "/teacher/materials/new", { waitUntil: "load" });
  await page.type("#material-title", "Huge lecture");
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "hh-")), "huge.pdf");
  writeFileSync(file, Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(10 * 1024 * 1024)]));
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click("#material-file")]);
  await chooser.accept([file]);
  await page.click("[data-teacher-material-form] button[type=submit]");
  await page.waitForSelector("[data-upload-error]");
  assert.match(await page.$eval("[data-upload-error]", (el) => el.textContent ?? ""), /at most 10 MiB/);
  const stored = await (await fetch(env.supabase().origin + "/__test/storage")).json();
  assert.deepEqual(stored.objects, []);
  await context.close();
});

test("a file whose contents don't match its type is uploaded, checked, refused and removed", async () => {
  const { context, page } = await signedInPage(TEACHER);
  await page.goto(env.origin() + "/teacher/materials/new", { waitUntil: "load" });
  await page.type("#material-title", "Fake PDF");
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "hh-")), "fake.pdf");
  writeFileSync(file, "this is not a PDF");
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click("#material-file")]);
  await chooser.accept([file]);
  await page.click("[data-teacher-material-form] button[type=submit]");
  await page.waitForSelector("[data-upload-error]", { timeout: 20000 });
  assert.match(await page.$eval("[data-upload-error]", (el) => el.textContent ?? ""), /valid PDF/);
  const stored = await (await fetch(env.supabase().origin + "/__test/storage")).json();
  assert.deepEqual(stored.objects, [], "the refused file is deleted from storage");
  await context.close();
});

async function upload(page, title, fileName, contents) {
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "hh-")), fileName);
  writeFileSync(file, contents);
  await page.goto(env.origin() + "/teacher/materials/new", { waitUntil: "load" });
  await page.type("#material-title", title);
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click("#material-file")]);
  await chooser.accept([file]);
  await page.click("[data-teacher-material-form] button[type=submit]");
  await page.waitForFunction((t) => location.pathname === "/teacher/materials" && document.body.textContent.includes(t), { timeout: 20000 }, title);
  return page.$eval(`[data-teacher-material]`, (el) => el.getAttribute("data-teacher-material"));
}

test("a PDF opens read-only in a frame from a short-lived signed link, with a full-screen button", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
  const id = await upload(page, "Heap lecture", "heaps.pdf", pdf);
  const res = await page.goto(env.origin() + `/materials/${id}/preview`, { waitUntil: "load" });
  const csp = res.headers()["content-security-policy"];
  const src = await page.$eval("[data-pdf-frame]", (el) => el.getAttribute("src"));
  assert.match(src, /\/storage\/v1\/object\/sign\/teacher-materials\/.+\.pdf\?token=/);
  assert.match(csp, /frame-src 'self' http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/sign\/teacher-materials\//, "the page may frame only signed material links");
  const file = await fetch(src);
  assert.equal(file.headers.get("content-type"), "application/pdf");
  assert.equal(await file.text(), pdf);
  assert.ok(await page.$("[data-fullscreen-toggle]"));
  assert.match(await page.$eval("[data-viewer-area]", (el) => el.textContent ?? ""), /read-only/);

  // Download goes to a signed link that saves the original under its name.
  const download = await page.$eval("[data-download-material]", (el) => el.getAttribute("href"));
  assert.match(download, /download=heaps\.pdf/);
  const saved = await fetch(download);
  assert.match(saved.headers.get("content-disposition") ?? "", /attachment; filename="heaps\.pdf"/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("a C++ file is shown as code, and its button opens it in the editor as one of the reader's programs", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const code = "#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << 42 << endl;\n    return 0;\n}\n";
  const id = await upload(page, "Answer program", "answer.cpp", code);
  await page.goto(env.origin() + "/teacher/materials", { waitUntil: "load" });
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click(`[data-teacher-material="${id}"] [data-open-material-preview]`)]);
  assert.equal(await page.$eval("[data-code-text]", (el) => el.textContent), code);
  await page.click("[data-open-in-editor]");
  await page.waitForFunction(() => location.pathname === "/editor", { timeout: 15000 });
  await page.waitForSelector("textarea[data-code-input]");
  assert.equal(await page.$eval("textarea[data-code-input]", (el) => el.value), code);
  assert.match(await page.$eval("body", (el) => el.textContent ?? ""), /Answer program/);

  // Back leaves the editor for the file, then the workspace; neither sends the reader forward again.
  await page.goBack();
  await page.waitForSelector("[data-code-text]");
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.equal(await page.evaluate(() => location.pathname), `/materials/${id}/preview`);
  await page.goBack();
  await page.waitForFunction(() => location.pathname === "/teacher/materials", { timeout: 15000 });

  // Opening it again reuses the same program instead of making copies.
  await page.goto(env.origin() + `/materials/${id}/preview`, { waitUntil: "load" });
  await page.click("[data-open-in-editor]");
  await page.waitForFunction(() => location.pathname === "/editor", { timeout: 15000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("heaphop.editor.v1:"))) ?? "{}"));
  assert.equal(saved.snippets.filter((s) => s.title === "Answer program").length, 1);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test("after a file is deleted in one tab, another open tab drops it without a reload", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const id = await upload(page, "Twice open", "twice.cpp", "int main() { return 0; }\n");
  const other = await context.newPage();
  await other.goto(env.origin() + "/teacher/materials", { waitUntil: "load" });
  await other.evaluate(() => { window.__sameDocument = true; });
  const row = `[data-teacher-material="${id}"]`;
  assert.ok(await other.$(row));

  await page.bringToFront();
  await page.goto(env.origin() + "/teacher/materials", { waitUntil: "load" });
  await page.click(`${row} [data-more-menu] > summary`);
  await page.click(`${row} [data-delete-material-confirm] summary`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click(`${row} [data-delete-material]`)]);
  assert.match(await page.$eval("[data-banner=ok]", (el) => el.textContent ?? ""), /Material deleted/);

  await other.bringToFront();
  await other.evaluate(() => window.dispatchEvent(new Event("focus")));
  await other.waitForFunction((r) => !document.querySelector(r), { timeout: 15000 }, row);
  assert.equal(await other.evaluate(() => window.__sameDocument), true, "no reload happened");
  await context.close();
});
