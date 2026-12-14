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

test("an active teacher can open the private workspace and sees a separate My Lessons area", async () => {
  const { context, page } = await signedInPage(TEACHER);
  const response = await page.goto(env.origin() + "/teacher", { waitUntil: "load" });
  assert.equal(response?.status(), 200);
  await page.waitForSelector("[data-teacher-workspace]");
  assert.match(await page.$eval("h1", (el) => el.textContent ?? ""), /Welcome, Test/);
  assert.equal(await page.$eval("[data-my-lessons] h2", (el) => el.textContent?.trim()), "My lessons");
  assert.match(await page.$eval("[data-my-lessons]", (el) => el.textContent ?? ""), /No lessons yet/);
  // One row of icon tabs reaches every part of the workspace.
  assert.deepEqual(await page.$$eval("[data-teacher-nav-item]", (items) => items.map((a) => a.textContent)), ["Workspace", "Classrooms", "New lesson", "Upload file"]);
  assert.equal(await page.$eval("[data-teacher-nav-item][aria-current=page]", (a) => a.getAttribute("data-teacher-nav-item")), "workspace");
  assert.equal(await page.$$eval("[data-workspace-stat]", (cards) => cards.length), 4);

  await page.click("[data-profile-button]");
  await page.waitForSelector("[data-teacher-portal-link]");
  assert.equal(await page.$eval("[data-teacher-portal-link]", (el) => el.textContent), "Teacher workspace");
  assert.equal(await page.$("[data-admin-link]"), null);

  const learnResponse = await page.goto(env.origin() + "/learn", { waitUntil: "load" });
  assert.equal(learnResponse?.status(), 200);
  await page.waitForSelector("[data-teaching-library]");
  assert.equal(await page.$eval("[data-teaching-library] h2", (el) => el.textContent), "My teaching materials");
  assert.match(await page.$eval("[data-teaching-library]", (el) => el.textContent ?? ""), /Upload your first file/);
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
