import { test } from "node:test";
import assert from "node:assert/strict";
import { EVERYTHING, filterLibrary } from "@/core/library";

const items = [
  { title: "Walk a list", text: "Follow next to NULL", topic: "lists", shared: true, changedAt: "2026-12-01T00:00:00Z" },
  { title: "AVL rotation", text: "Balance a tree", topic: "avl", shared: false, changedAt: "2026-12-03T00:00:00Z" },
  { title: "Notes", text: "notes.pdf", topic: null, shared: false, changedAt: "2026-12-04T00:00:00Z" },
];
const titles = (filter: Partial<typeof EVERYTHING>) => filterLibrary(items, { ...EVERYTHING, ...filter }).map((i) => i.title);

test("the library is newest first unless sorted by title", () => {
  assert.deepEqual(titles({}), ["Notes", "AVL rotation", "Walk a list"]);
  assert.deepEqual(titles({ sort: "title" }), ["AVL rotation", "Notes", "Walk a list"]);
  assert.equal(items[0].title, "Walk a list", "the original order is untouched");
});

test("search needs every word, in the title or the rest, in any case", () => {
  assert.deepEqual(titles({ query: "  LIST null " }), ["Walk a list"]);
  assert.deepEqual(titles({ query: "list tree" }), []);
  assert.deepEqual(titles({ query: ".pdf" }), ["Notes"]);
});

test("sharing and topic narrow the list together", () => {
  assert.deepEqual(titles({ sharing: "shared" }), ["Walk a list"]);
  assert.deepEqual(titles({ sharing: "private" }), ["Notes", "AVL rotation"]);
  assert.deepEqual(titles({ sharing: "private", topic: "lists" }), []);
});
