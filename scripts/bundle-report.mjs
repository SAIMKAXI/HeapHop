// Measure the JavaScript payload a fresh browser receives on key HeapHop routes.
// Cache is disabled for each page so the report reflects an actual first visit.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { launchBrowser } from "./browser.mjs";
import { logIn, startSite, STUDENT } from "../tests/e2e/harness.mjs";
import { startFakeSupabase } from "../tests/e2e/fake-supabase.mjs";

const routes = [
  { path: "/", ready: "main" },
  { path: "/editor", ready: "textarea[data-code-input]" },
  { path: "/learn", ready: "main" },
];

const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

async function measureRoute(browser, origin, route) {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

  try {
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(origin + route.path, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    await page.waitForSelector(route.ready, { timeout: 20_000 });
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 12_000 }).catch(() => {});
    await page.evaluate(() => new Promise((resolveFrame) => {
      requestAnimationFrame(() => requestAnimationFrame(resolveFrame));
    }));

    const finalPath = new URL(page.url()).pathname;
    if (finalPath !== route.path) {
      throw new Error(`${route.path} redirected to ${finalPath}; the route did not load in the expected session`);
    }

    const data = await page.evaluate(() => {
      const scripts = performance.getEntriesByType("resource")
        .filter((entry) => {
          const url = new URL(entry.name);
          return url.origin === location.origin
            && url.pathname.startsWith("/_next/static/")
            && url.pathname.endsWith(".js");
        })
        .map((entry) => ({
          path: new URL(entry.name).pathname,
          encodedBytes: Math.max(0, Math.round(entry.encodedBodySize || 0)),
          transferBytes: Math.max(0, Math.round(entry.transferSize || 0)),
          decodedBytes: Math.max(0, Math.round(entry.decodedBodySize || 0)),
          durationMs: Math.max(0, Math.round((entry.duration || 0) * 10) / 10),
        }))
        .sort((a, b) => b.encodedBytes - a.encodedBytes);

      const navigation = performance.getEntriesByType("navigation")[0];
      return {
        scripts,
        timing: navigation ? {
          ttfbMs: Math.round(navigation.responseStart * 10) / 10,
          domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd * 10) / 10,
          loadEventMs: Math.round(navigation.loadEventEnd * 10) / 10,
        } : null,
      };
    });

    if (pageErrors.length) {
      throw new Error(`${route.path} produced browser errors: ${pageErrors.join("; ")}`);
    }
    if (!data.scripts.length || data.scripts.every((script) => script.encodedBytes === 0)) {
      throw new Error(`${route.path} did not expose measurable Next.js JavaScript resources`);
    }

    const encodedJsBytes = data.scripts.reduce((sum, script) => sum + script.encodedBytes, 0);
    const transferJsBytes = data.scripts.reduce((sum, script) => sum + script.transferBytes, 0);
    const decodedJsBytes = data.scripts.reduce((sum, script) => sum + script.decodedBytes, 0);
    const largestChunkBytes = Math.max(...data.scripts.map((script) => script.encodedBytes));

    return {
      path: route.path,
      scriptRequests: data.scripts.length,
      encodedJsBytes,
      transferJsBytes,
      decodedJsBytes,
      largestChunkBytes,
      timing: data.timing,
      scripts: data.scripts,
    };
  } finally {
    await cdp.detach().catch(() => {});
    await page.close();
  }
}

let supabase;
let server;
let browser;
try {
  supabase = await startFakeSupabase();
  await supabase.addUser(STUDENT);
  server = await startSite(supabase);
  browser = await launchBrowser();
  await logIn(browser, server.origin, STUDENT);

  const measuredRoutes = [];
  for (const route of routes) {
    measuredRoutes.push(await measureRoute(browser, server.origin, route));
  }

  const report = {
    schemaVersion: 1,
    label: process.env.BUNDLE_LABEL ?? "candidate",
    commit: process.env.BUNDLE_COMMIT ?? "unknown",
    cacheDisabled: true,
    viewport: "1440x900",
    routes: measuredRoutes,
  };

  const outputFlag = process.argv.indexOf("--output");
  const outputPath = outputFlag >= 0 ? process.argv[outputFlag + 1] : "artifacts/bundle-report.json";
  if (!outputPath) throw new Error("Pass a path after --output.");
  const absoluteOutput = resolve(process.cwd(), outputPath);
  await mkdir(dirname(absoluteOutput), { recursive: true });
  await writeFile(absoluteOutput, JSON.stringify(report, null, 2) + "\n");

  console.log(`HeapHop first-visit JavaScript payload — ${report.label} (${report.commit})`);
  console.log("| Route | JS requests | Encoded JS | Transferred JS | Decoded JS | Largest chunk |");
  console.log("|---|---:|---:|---:|---:|---:|");
  for (const route of measuredRoutes) {
    console.log(`| ${route.path} | ${route.scriptRequests} | ${kib(route.encodedJsBytes)} | ${kib(route.transferJsBytes)} | ${kib(route.decodedJsBytes)} | ${kib(route.largestChunkBytes)} |`);
  }
  console.log(`\nSaved report: ${absoluteOutput}`);
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  await supabase?.close().catch(() => {});
}
