// The website, the rate-limit Edge Function and the browser-test fake must agree on every rule;
// the Edge Function rejects any rule or window it does not list, and any higher max.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RULES } from "../../src/server/rate-limit";

const ROOT = join(import.meta.dirname, "..", "..");

function rulesIn(file: string, pattern: RegExp): Record<string, { max: number; seconds: number }> {
  const text = readFileSync(join(ROOT, file), "utf8");
  const out: Record<string, { max: number; seconds: number }> = {};
  for (const m of text.matchAll(pattern)) out[m[1]] = { max: Number(m[2]), seconds: Number(m[3]) };
  return out;
}

test("the rate-limit Edge Function lists exactly the website's rules", () => {
  const edge = rulesIn("supabase/functions/rate-limit/index.ts", /^\s+(\w+): \{ max: (\d+), seconds: (\d+) \},$/gm);
  assert.deepEqual(edge, { ...RULES });
});

test("the browser-test fake lists exactly the website's rules", () => {
  const fake = rulesIn("tests/e2e/fake-supabase.mjs", /(\w+): \[(\d+), (\d+)\]/g);
  assert.deepEqual(fake, { ...RULES });
});
