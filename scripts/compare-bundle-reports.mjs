// Compare first-visit route JavaScript against the fixed Phase 2 baseline.
import { readFile, writeFile, appendFile } from "node:fs/promises";

const [baselinePath, candidatePath, outputPath] = process.argv.slice(2);
if (!baselinePath || !candidatePath) {
  throw new Error("Usage: node scripts/compare-bundle-reports.mjs <phase-2.json> <candidate.json> [comparison.md]");
}

const [baseline, candidate] = await Promise.all([
  readFile(baselinePath, "utf8").then(JSON.parse),
  readFile(candidatePath, "utf8").then(JSON.parse),
]);

const maxRegressionPercent = Number(process.env.MAX_BUNDLE_REGRESSION_PERCENT ?? "10");
const largestChunkTargetBytes = 200 * 1024;
if (!Number.isFinite(maxRegressionPercent) || maxRegressionPercent < 0) {
  throw new Error("MAX_BUNDLE_REGRESSION_PERCENT must be a non-negative number.");
}

const baselineRoutes = new Map(baseline.routes.map((route) => [route.path, route]));
const candidateRoutes = new Map(candidate.routes.map((route) => [route.path, route]));
const paths = ["/", "/editor", "/learn"];
const rows = [];
let failed = false;

const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
for (const path of paths) {
  const before = baselineRoutes.get(path);
  const after = candidateRoutes.get(path);
  if (!before || !after || before.encodedJsBytes <= 0 || after.encodedJsBytes <= 0) {
    throw new Error(`Missing or invalid measurement for ${path} in one of the reports.`);
  }

  const deltaBytes = after.encodedJsBytes - before.encodedJsBytes;
  const deltaPercent = (deltaBytes / before.encodedJsBytes) * 100;
  const withinBudget = deltaPercent <= maxRegressionPercent;
  const largestChunkWithinTarget = after.largestChunkBytes <= largestChunkTargetBytes;
  if (!withinBudget) failed = true;

  rows.push({
    path,
    before: before.encodedJsBytes,
    after: after.encodedJsBytes,
    deltaBytes,
    deltaPercent,
    largestChunk: after.largestChunkBytes,
    withinBudget,
    largestChunkWithinTarget,
  });
}

const lines = [
  "## Phase 4 — First-visit JavaScript budget",
  "",
  `Baseline: Phase 2 (${baseline.commit}) · Candidate: ${candidate.label} (${candidate.commit})`,
  "",
  `Regression guard: no route may grow more than ${maxRegressionPercent}% over the Phase 2 baseline.`,
  "",
  "| Route | Phase 2 | Candidate | Change | Largest candidate chunk | Regression guard | 200 KiB chunk target |",
  "|---|---:|---:|---:|---:|---|---|",
  ...rows.map((row) => `| ${row.path} | ${kib(row.before)} | ${kib(row.after)} | ${row.deltaPercent >= 0 ? "+" : ""}${row.deltaPercent.toFixed(1)}% | ${kib(row.largestChunk)} | ${row.withinBudget ? "PASS" : "FAIL"} | ${row.largestChunkWithinTarget ? "met" : "above target"} |`),
  "",
  "The 200 KiB single-chunk figure is reported as an optimization target; the CI gate is the measured route-level regression guard.",
  "",
  failed ? "**Result: FAILED** — one or more routes exceeded the allowed regression." : "**Result: PASSED** — all measured routes stayed within the regression guard.",
];
const markdown = lines.join("\n") + "\n";
console.log(markdown);
if (outputPath) await writeFile(outputPath, markdown);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
if (failed) process.exitCode = 1;
