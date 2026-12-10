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
    ".pdf,.docx,.cpp,.cc,.cxx,.h,.hpp,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain");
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
