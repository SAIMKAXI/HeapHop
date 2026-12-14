import { test } from "node:test";
import assert from "node:assert/strict";
import { isShareCode, shareCode } from "../../src/core/share-code";
import { EXAMPLES } from "../../content/examples";
import { LESSONS } from "../../content/lessons";
import { shareCode as browserShareCode } from "../e2e/share-code.mjs";

test("every lesson and example has its own short, meaningless link code", () => {
  const codes = [...LESSONS.map((l) => shareCode("lesson", l.id)), ...EXAMPLES.map((e) => shareCode("example", e.id))];
  assert.equal(new Set(codes).size, codes.length, "no two links share a code");
  for (const code of codes) assert.ok(isShareCode(code), code);
  assert.doesNotMatch(codes.join(" "), /list|stack|heap|tree|sort/);
});

test("the browser tests compute the same codes", () => {
  for (const [kind, id] of [["lesson", "reverse-a-list"], ["example", "doubly"], ["lesson", "build-a-bst"]] as const) {
    assert.equal(browserShareCode(kind, id), shareCode(kind, id));
  }
  assert.equal(isShareCode("reverse-a-list"), false);
  assert.equal(isShareCode("<img src=x>"), false);
});
