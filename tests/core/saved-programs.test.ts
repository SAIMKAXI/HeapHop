import { test } from "node:test";
import assert from "node:assert/strict";
import { readProgramSave, readSavedPrograms } from "../../src/core/saved-programs";

const good = { id: "my:1", title: "List", code: "int main() {}", version: null };

test("only a complete, bounded save is accepted from a browser", () => {
  assert.deepEqual(readProgramSave({ ...good, extra: 1 }), good);
  assert.deepEqual(readProgramSave({ ...good, version: 3 })?.version, 3);
  for (const bad of [null, [], "x", {}, { ...good, id: "1" }, { ...good, id: "my:../x" }, { ...good, title: "" }, { ...good, title: "t".repeat(81) },
    { ...good, code: 7 }, { ...good, code: "x".repeat(100_001) }, { ...good, version: 0 }, { ...good, version: 1.5 }, { ...good, version: undefined }]) {
    assert.equal(readProgramSave(bad), undefined, JSON.stringify(bad)?.slice(0, 60));
  }
});

test("a response that isn't a list of programs is refused, so it can't look like an empty account", () => {
  for (const bad of [null, {}, [], { programs: "x" }, "<html>"]) assert.equal(readSavedPrograms(bad), undefined);
  assert.deepEqual(readSavedPrograms({ programs: [] }), []);
  assert.deepEqual(readSavedPrograms({ programs: [{ ...good, version: 2 }, { ...good }, 5] }), [{ ...good, version: 2 }]);
});
