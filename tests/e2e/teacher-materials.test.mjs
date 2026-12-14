// Module 9: private uploads are available only in the owner's teacher workspace.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, logIn, TEACHER, STUDENT, ADMIN } from "./harness.mjs";

const env = setupBrowser({ loggedIn: false, additionalUsers: [TEACHER] });

async function signedInPage(who) {
  const context = await env.browser().createBrowserContext();
  await logIn(context, env.origin(), who);
  const page = await context.newPage();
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
  assert.match(await page.$eval("main", (el) => el.textContent ?? ""), /20 MiB/i);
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
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-teacher-material-form] button[type=submit]")]);
  assert.equal(new URL(page.url()).pathname, "/teacher");
  const row = await page.$("[data-teacher-material]");
  assert.ok(row, "the uploaded file is listed");
  assert.match(await row.evaluate((el) => el.textContent ?? ""), /Private stack example[\s\S]*Private/);
  const before = await (await fetch(env.supabase().origin + "/__test/storage")).json();
  assert.equal(before.objects.length, 1);

  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-teacher-material] [data-delete-material]")]);
  assert.equal(await page.$("[data-teacher-material]"), null, "the file is gone from the list");
  const after = await (await fetch(env.supabase().origin + "/__test/storage")).json();
  assert.deepEqual(after.objects, [], "the stored file is removed too");
  assert.deepEqual(page.errors, []);
  await context.close();
});
