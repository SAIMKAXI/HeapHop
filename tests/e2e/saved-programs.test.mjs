// The Editor's programs kept with the account: another computer, a lost connection, a shared one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setEditorCode } from "../../scripts/browser.mjs";
import { logIn, setupBrowser, STUDENT } from "./harness.mjs";

const OTHER = { email: "other-student@heaphop.test", password: "Other-Student-Pass-42", fullName: "Other Student", university: "Air University" };
const { newPage, origin, supabase, browser } = setupBrowser({ additionalUsers: [OTHER] });

const code = (page) => page.$eval("textarea[data-code-input]", (t) => t.value);
const synced = (page, status = "saved") => page.waitForSelector(`[data-sync=${status}]`, { timeout: 15000 });
const program = (n) => `int main() {\n    int value = ${n};\n    return 0;\n}`;
const stored = async (who = STUDENT) => (await supabase().programs(who.email)).map((p) => p.code);
const until = async (check, what) => {
  for (let i = 0; i < 80; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(what);
};
/** Another computer: its own cookies and storage. */
async function computer(who) {
  const context = await browser().createBrowserContext();
  await logIn(context, origin(), who);
  const page = await context.newPage();
  await page.goto(origin() + "/editor", { waitUntil: "load" });
  await synced(page);
  return { context, page };
}

test("a program follows the student to another computer, and so do later changes and deletions", async () => {
  const page = await newPage();
  await synced(page);
  assert.deepEqual(await stored(), [], "an untouched starter is not saved");
  await setEditorCode(page, program(1));
  await until(async () => (await stored())[0] === program(1), "the program was not saved");
  await synced(page);

  const lab = await computer(STUDENT);
  assert.equal(await code(lab.page), program(1));
  assert.equal(await lab.page.$$eval("[data-snippet]", (s) => s.length), 1);
  await setEditorCode(lab.page, program(2));
  await until(async () => (await stored())[0] === program(2), "the change was not saved");
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction((c) => document.querySelector("textarea[data-code-input]")?.value === c, { timeout: 15000 }, program(2));

  await page.click("[data-snippet] [data-delete-snippet]");
  await until(async () => (await stored()).length === 0, "the deletion did not reach the account");
  await lab.page.reload({ waitUntil: "load" });
  await lab.page.waitForFunction((c) => document.querySelector("textarea[data-code-input]")?.value !== c, { timeout: 15000 }, program(2));
  assert.deepEqual(page.errors, []);
  await lab.context.close();
});

test("the last words typed before the page closes are saved", async () => {
  const page = await newPage();
  await synced(page);
  await setEditorCode(page, program(3));
  await page.goto(origin() + "/faq", { waitUntil: "load" });
  await until(async () => (await stored()).includes(program(3)), "the closing save did not arrive");
});

test("without a connection the work stays in the browser and is saved once it is back", async () => {
  const page = await newPage();
  await synced(page);
  await supabase().programsDown(true);
  try {
    await setEditorCode(page, program(4));
    await synced(page, "waiting");
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction((c) => document.querySelector("textarea[data-code-input]")?.value === c, {}, program(4));
  } finally {
    await supabase().programsDown(false);
  }
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await until(async () => (await stored()).includes(program(4)), "the program was not saved afterwards");
  await synced(page);
});

test("two students on one computer do not see each other's programs", async () => {
  const context = await browser().createBrowserContext();
  await logIn(context, origin(), STUDENT);
  const page = await context.newPage();
  await supabase().resetPrograms();
  await page.goto(origin() + "/editor", { waitUntil: "load" });
  await synced(page);
  await setEditorCode(page, program(5));
  await until(async () => (await stored()).includes(program(5)), "not saved");
  await context.deleteCookie(...(await context.cookies()));
  await logIn(context, origin(), OTHER);
  await page.goto(origin() + "/editor", { waitUntil: "load" });
  await synced(page);
  assert.match(await code(page), /^#include <iostream>/);
  assert.deepEqual(await stored(OTHER), []);
  await context.close();
});

test("the address answers only the signed-in student's own page", async () => {
  const page = await newPage();
  await synced(page);
  const body = JSON.stringify({ id: "my:x", title: "X", code: "x", version: null });
  assert.equal(await page.evaluate(async (b) => (await fetch("/editor/programs", { method: "PUT", body: b.replace("my:x", "../x") })).status, body), 400);
  const cookies = (await page.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const from = (headers) => fetch(origin() + "/editor/programs", { method: "PUT", body, headers, redirect: "manual" });
  assert.equal((await from({ cookie: cookies, origin: "https://evil.example" })).status, 400);
  assert.equal((await from({ cookie: cookies })).status, 400);
  assert.equal((await from({ origin: origin() })).status, 307);
  assert.deepEqual(await stored(), []);
});
