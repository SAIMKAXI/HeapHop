import { test } from "node:test";
import assert from "node:assert/strict";
import { accountReference, isReference, reviewMailto } from "../../src/server/reference";

const SECRET = "test-secret-for-references";

test("a reference code is short, fixed for an email (any capitals), and different for another email", async () => {
  const a = await accountReference(SECRET, "zara@heaphop.test");
  assert.match(a, /^HH-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(await accountReference(SECRET, "  Zara@HeapHop.test "), a);
  assert.notEqual(await accountReference(SECRET, "other@heaphop.test"), a);
  assert.notEqual(await accountReference("another-secret", "zara@heaphop.test"), a, "it depends on the secret, so nobody can make one from an email");
  assert.ok(!a.toLowerCase().includes("zara"));
});

test("only well-formed codes are accepted from an address bar", () => {
  assert.ok(isReference("HH-7F3A-91C2"));
  for (const bad of ["", "HH-7F3A", "hh-7f3a-91c2", "HH-7F3A-91C2<script>", "HH-GGGG-0000", null, undefined, ["HH-7F3A-91C2"]]) assert.equal(isReference(bad), false, String(bad));
});

test("the review request is an email to support with the code and a polite, pre-written text", () => {
  const url = new URL(reviewMailto("HH-7F3A-91C2"));
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, "heaphop.support@gmail.com");
  assert.match(url.searchParams.get("subject")!, /HH-7F3A-91C2/);
  const body = url.searchParams.get("body")!;
  assert.match(body, /Reference code: HH-7F3A-91C2/);
  assert.match(body, /never send your password/i);
  assert.doesNotMatch(new URL(reviewMailto(null)).searchParams.get("body")!, /Reference code/);
});
