// Use cases across the site: the landing page and its demo, the navigation, the content
// pages, and Learn's addresses (opening, sharing and leaving a lesson).
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, textOf } from "./harness.mjs";
import { learnHref, shareCode } from "./share-code.mjs";

const { newPage, origin } = setupBrowser();
const PAGES = ["/", "/learn", "/editor", "/faq", "/about", "/privacy", "/terms", "/supported"];

test("the landing page starts its live demo on entry, then it plays and leads to Learn and the Editor", async () => {
  const page = await newPage({ path: "/", ready: "[data-live-demo-player] .hh-node" });
  assert.ok(await page.$("[data-live-demo-player] .hh-node"), "the interpreter has produced the live visualization without scrolling");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "the demo starts at the top of the page");
  const stepText = () => page.$eval("[data-live-demo-player]", (d) => d.textContent.match(/step ([0-9]+)/)?.[1]);
  const first = await stepText();
  await page.waitForFunction((s) => document.querySelector("[data-live-demo]").textContent.match(/step ([0-9]+)/)?.[1] !== s, { timeout: 5000 }, first);
  await page.click("[data-live-demo-player] button[aria-label='Pause the demo']");
  const paused = await stepText();
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await stepText(), paused, "pausing stops the demo");
  assert.deepEqual(await page.$$eval("[data-cta]", (a) => a.map((x) => x.getAttribute("href"))), ["/learn", "/editor"]);
  assert.deepEqual(page.errors, []);
  await Promise.all([page.waitForNavigation(), page.click("[data-cta='editor']")]);
  await page.waitForSelector("textarea[data-code-input]");
});

test("every page loads without errors, marks itself in the navigation, and every link on it works", async () => {
  const links = new Set();
  for (const path of PAGES) {
    const page = await newPage({ path, ready: "header" });
    const marked = (nav) => page.$$eval(`header nav[aria-label='${nav}'] [aria-current='page']`, (a) => a.map((x) => x.getAttribute("href")));
    if (["/learn", "/editor", "/faq", "/about"].includes(path)) {
      assert.deepEqual(await marked("Site"), [path], `${path} is marked in the header`);
      assert.deepEqual(await marked("Site menu"), [path], `and in the phone menu`);
    }
    for (const href of await page.$$eval("a[href^='/']", (a) => a.map((x) => x.getAttribute("href")))) links.add(href);
    assert.deepEqual(page.errors, [], path);
    await page.close();
  }
  for (const href of links) {
    const res = await fetch(origin() + href);
    assert.equal(res.status, 200, `${href} is reachable`);
  }
});

test("About lists the five team members, FAQ answers open, Privacy says where programs run and are saved", async () => {
  const page = await newPage({ path: "/about", ready: "[data-team-member]" });
  assert.deepEqual(await page.$$eval("[data-team-member] span span:first-child", (s) => s.map((x) => x.textContent)),
    ["M. Saim", "Yemna Khan", "Muhammad Musa", "Eeman Athar Malik", "Syeda Nazalia Zehra"]);
  await page.goto(origin() + "/faq");
  await page.click("[data-faq] summary");
  assert.equal(await page.$eval("[data-faq]", (d) => d.open), true);
  await page.goto(origin() + "/privacy");
  const privacy = await textOf(page, "main");
  assert.match(privacy, /Website Editor programs run in your browser, not on our servers\. HeapHop saves them to your account/);
  for (const must of [
    /What we store/,
    /network addresses and email addresses/i,
    /repeated automated attempts/i,
    /Who can see your information/,
    /Cookies/,
    /Supabase/,
    /Vercel/,
    /hCaptcha/,
    /IP address/,
    /Intuition Machines/,
    /Deleting your files and account/,
    /heaphop\.support@gmail\.com/,
    /never ask you to send your password/i,
  ]) assert.match(privacy, must);
  for (const stale of [/no accounts/i, /no cookies/i, /no personal information/i]) assert.doesNotMatch(privacy, stale);
  await page.goto(origin() + "/terms");
  const terms = await textOf(page, "main");
  for (const must of [/Terms of service/, /Your account/, /Fair use/, /I am\s+human/, /Keep your password to yourself/, /not a compiler/, /No guarantee/, /heaphop\.support@gmail\.com/]) assert.match(terms, must);
  assert.match(await page.$eval("main a[href='/privacy']", (a) => a.textContent), /privacy policy/);
  await page.goto(origin() + "/about");
  assert.doesNotMatch(await textOf(page, "main"), /no accounts|does not collect any data/i);
});

test("Learn: opening a lesson changes the address, Back returns to its topic, and a shared link opens the lesson", async () => {
  const page = await newPage({ path: "/learn/binary-search-trees", ready: "[data-lesson]" });
  await page.click("[data-lesson='build-a-bst']");
  await page.waitForSelector("[data-lesson-card]");
  assert.equal(new URL(page.url()).search, `?v=${shareCode("lesson", "build-a-bst")}`, "the address holds a short code, not the lesson's name");
  assert.match(await textOf(page, "[data-back]"), /Binary search trees/, "Back names the topic");
  await page.goBack();
  await page.waitForSelector("[data-topic='bst']");
  assert.equal(new URL(page.url()).pathname, "/learn/binary-search-trees");
  assert.equal(new URL(page.url()).search, "");

  await page.goto(origin() + learnHref("lesson", "search-a-bst"));
  await page.waitForSelector("[data-lesson-card]");
  await page.click("[data-back]");
  await page.waitForSelector("[data-topic-grid]");
  assert.equal(new URL(page.url()).pathname, "/learn");
  assert.equal(new URL(page.url()).search, "");

  // Old-style and made-up addresses open nothing.
  await page.goto(origin() + "/learn?lesson=search-a-bst");
  await page.waitForSelector("[data-topic-grid]");
  await page.goto(origin() + "/learn?v=zzzzzzz");
  assert.match(await page.waitForSelector("[data-run-error]").then((e) => e.evaluate((x) => x.textContent)), /doesn't lead to a lesson/);
  assert.deepEqual(page.errors, []);
});
