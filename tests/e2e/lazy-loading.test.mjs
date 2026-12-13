// Regression guard for the Phase 3 route-startup split.
// The interpreter and memory visualizer must not be downloaded until a valid
// program is run; editor errors must continue to stay in the editor.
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


test("the landing page defers the live demo visualizer chunk until the demo approaches view", async () => {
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

  await page.goto(origin() + "/", { waitUntil: "load" });
  await page.waitForSelector("[data-live-demo-lazy]");
  await Promise.all(bodyReads);
  assert.equal(
    scriptBodies.join("\\n").includes("A three-node list, built, walked and freed"),
    false,
    "the deferred demo player marker must not be downloaded on initial page entry",
  );

  await page.$eval("[data-live-demo-lazy]", (element) => element.scrollIntoView({ block: "center" }));
  await page.waitForSelector("[data-live-demo-player] .hh-node");
  await Promise.all(bodyReads);
  assert.equal(
    scriptBodies.join("\\n").includes("A three-node list, built, walked and freed"),
    true,
    "the deferred demo player chunk loads when the demo becomes visible",
  );
  assert.deepEqual(page.errors, []);
  await page.close();
});
