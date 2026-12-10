// About, FAQ and Privacy: a full-width header with a live 3D scene, content that uses the
// width of a laptop screen, a short privacy policy, and GitHub links that open a new issue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupBrowser, textOf } from "./harness.mjs";

const { newPage } = setupBrowser({ loggedIn: false });
const box = (page, sel) => page.$$eval(sel, (els) => els.map((e) => ({ left: e.offsetLeft, top: e.offsetTop, width: e.offsetWidth })));

test("each page has a full-width header with its own live 3D scene, and no errors", async () => {
  for (const [path, name] of [["/about", "about"], ["/faq", "faq"], ["/privacy", "privacy"], ["/terms", "terms"]]) {
    const page = await newPage({ path, ready: "[data-page-hero]" });
    assert.ok(await page.$(`[data-page-hero] canvas[data-page-scene='${name}']`), `${path}: its scene is in the header`);
    const hero = await page.$eval("[data-page-hero] > div", (d) => d.offsetWidth);
    assert.ok(hero > 1000, `${path}: the header uses the width (${hero}px)`);
    await new Promise((r) => setTimeout(r, 800));
    assert.deepEqual(page.errors, [], `${path}: no errors, even where WebGL is unavailable`);
    await page.close();
  }
});

test("FAQ questions sit in two columns of cards on a laptop and one column on a phone", async () => {
  const page = await newPage({ path: "/faq", ready: "[data-faq]" });
  const cards = await box(page, "[data-faq]");
  assert.equal(new Set(cards.map((c) => c.left)).size, 2, "two columns");
  await page.click("[data-faq] summary");
  assert.equal(await page.$eval("[data-faq]", (d) => d.open), true);
  const phone = await newPage({ path: "/faq", ready: "[data-faq]", width: 390, height: 844 });
  assert.equal(new Set((await box(phone, "[data-faq]")).map((c) => c.left)).size, 1, "one column on a phone");
});

test("About puts the story and the team side by side; Privacy and Terms are concise sets of cards in two columns", async () => {
  const about = await newPage({ path: "/about", ready: "[data-team]" });
  const [team] = await box(about, "[data-team]");
  const [story] = await box(about, "section:not([data-team])");
  assert.ok(team.left > story.left + story.width - 10, "team beside the story");
  assert.equal(await about.$$eval("[data-team-member]", (l) => l.length), 5);

  const privacy = await newPage({ path: "/privacy", ready: "[data-privacy-section]" });
  const sections = await box(privacy, "[data-privacy-section]");
  assert.equal(sections.length, 7, "only the necessary sections");
  assert.equal(new Set(sections.map((s) => s.left)).size, 2, "two columns");
  assert.ok((await textOf(privacy, "main")).length < 6500, "privacy page stays within a readable length");

  const terms = await newPage({ path: "/terms", ready: "[data-terms-section]" });
  const termCards = await box(terms, "[data-terms-section]");
  assert.equal(new Set(termCards.map((s) => s.left)).size, 2, "terms in two columns too");
  assert.ok((await textOf(terms, "main")).length < 6500, "terms page stays within a readable length");
});

test("the privacy policy's contact boxes write to support in Gmail or an email app, the deletion one pre-written", async () => {
  const page = await newPage({ path: "/privacy", ready: "[data-delete-request]" });
  const del = new URL(await page.$eval("[data-delete-request] [data-mailto]", (a) => a.href));
  assert.equal(del.protocol + del.pathname, "mailto:heaphop.support@gmail.com");
  assert.equal(del.searchParams.get("subject"), "Please delete my HeapHop account");
  assert.match(del.searchParams.get("body"), /from the email address of the account/);
  // A mailto: link opens nothing on a computer with no email app, so Gmail is offered too, with the same email.
  const gmail = new URL(await page.$eval("[data-delete-request] [data-gmail]", (a) => a.href));
  assert.equal(gmail.origin + gmail.pathname, "https://mail.google.com/mail/");
  assert.equal(gmail.searchParams.get("view"), "cm");
  assert.equal(gmail.searchParams.get("to"), "heaphop.support@gmail.com");
  assert.equal(gmail.searchParams.get("su"), "Please delete my HeapHop account");
  assert.equal(gmail.searchParams.get("body"), del.searchParams.get("body"));
  assert.equal(await page.$eval("[data-delete-request] [data-gmail]", (a) => a.target), "_blank");
  assert.equal(await page.$eval("[data-delete-request] [data-support-email]", (e) => e.textContent), "heaphop.support@gmail.com");
  const contact = new URL(await page.$eval("[data-contact] [data-mailto]", (a) => a.href));
  assert.equal(contact.protocol + contact.pathname, "mailto:heaphop.support@gmail.com");
  assert.equal(new URL(await page.$eval("[data-contact] [data-gmail]", (a) => a.href)).searchParams.get("su"), "Question about HeapHop");
  // Copy puts the address on the clipboard and says so.
  const ctx = page.browserContext();
  await ctx.overridePermissions(new URL(page.url()).origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  await page.click("[data-contact] [data-copy-email]");
  await page.waitForFunction(() => document.querySelector("[data-contact] [data-copy-email]").textContent.includes("Copied"));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "heaphop.support@gmail.com");
  assert.deepEqual(page.errors, []);
});
