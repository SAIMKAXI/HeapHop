import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeHasSuffix } from "../../src/server/pwned";

test("a leaked-password range answer is matched by suffix, ignoring padding rows and letter case", () => {
  const body = "0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:3861493\r\n";
  assert.equal(rangeHasSuffix(body, "1e4c9b93f3f0682250b6cf8331b7ee68fd8"), true);
  assert.equal(rangeHasSuffix(body, "0018A45C4D1DEF81644B54AB7F969B88D65"), false, "padding rows have a count of 0");
  assert.equal(rangeHasSuffix(body, "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF"), false);
  assert.equal(rangeHasSuffix("", "1E4C9B93F3F0682250B6CF8331B7EE68FD8"), false);
});
