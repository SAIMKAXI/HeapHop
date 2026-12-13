// Regression guards for route startup boundaries and the eager landing-page experience.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clickRun, setEditorCode } from "../../scripts/browser.mjs";
import { fixture, setupBrowser } from "./harness.mjs";

const { browser, origin } = setupBrowser();

test("the editor defers interpreter and visualizer chunks until a successful run", async () => {
  const page = await browser().newPage();
  const scriptBodies = [];
  const bodyReads = [];
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") page.errors.push(message.text()); });
  page.on("response", (response) => {
    if (response.request().resourceType() !== "script" || !response.url().includes("/_next/")) return;
    bodyReads.push(response.text().then((body) => scriptBodies.push(body)).catch(() => {}));
  });

  await page.goto(origin() + "/editor", { waitUntil: "load" });
  await page.waitForSelector("textarea[data-code-input]");
  await Promise.all(bodyReads);

  const initialScripts = scriptBodies.join("\n");
  assert.equal(initialScripts.includes("data-vis-row"), false, "the visualizer chunk must stay unloaded on editor entry");
  assert.equal(initialScripts.includes("could not start its worker"), false, "the interpreter runtime must stay unloaded on editor entry");

  await setEditorCode(page, fixture("01_singly_struct_build.cpp"));
  await clickRun(page);
  await page.waitForSelector(".hh-canvas");
  await Promise.all(bodyReads);

  const afterRunScripts = scriptBodies.join("\n");
  assert.equal(afterRunScripts.includes("data-vis-row"), true, "the visualizer chunk loads after a trace is available");
  assert.equal(afterRunScripts.includes("could not start its worker"), true, "the interpreter runtime loads when the user runs code");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("the landing page starts the real interpreter demo without requiring a scroll", async () => {
  const page = await browser().newPage();
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") page.errors.push(message.text()); });

  await page.goto(origin() + "/", { waitUntil: "load" });
  await page.waitForSelector("[data-live-demo-player] .hh-node", { timeout: 15000 });

  const landingDemo = await page.$eval("[data-live-demo-player]", (element) => ({
    present: true,
    scrollY: window.scrollY,
    nodeCount: element.querySelectorAll(".hh-node").length,
    lazyShell: Boolean(document.querySelector("[data-live-demo-lazy]")),
  }));
  assert.equal(landingDemo.present, true, "the actual demo player is rendered on initial landing-page entry");
  assert.equal(landingDemo.scrollY, 0, "the demo must not require scrolling to start");
  assert.ok(landingDemo.nodeCount > 0, "the interpreter must produce the live node visualization");
  assert.equal(landingDemo.lazyShell, false, "the landing page must not use the deferred placeholder shell");
  assert.deepEqual(page.errors, []);
  await page.close();
});
