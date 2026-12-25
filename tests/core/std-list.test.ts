// std::list is available in the website Editor, but not globally or in Learn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "../../src/core/interpreter";

const LIST_CODE = [
  "#include <iostream>",
  "#include <list>",
  "int main() {",
  "    std::list<int> values = {3, 1, 2, 2};",
  "    values.sort();",
  "    values.unique();",
  "    values.push_front(0);",
  "    values.push_back(4);",
  '    std::cout << values.front() << " " << values.back() << " " << values.size() << std::endl;',
  '    for (int value : values) std::cout << value << " ";',
  "    return 0;",
  "}"
].join("\n");

function editorRun(code: string) {
  return run(code, undefined, "", { stdList: true });
}

test("std::list is rejected by default and accepted when the Editor opts in", () => {
  const defaultRun = run(LIST_CODE);
  assert.equal(defaultRun.ok, false, "Learn and default website runs must not gain std::list implicitly");

  const editor = editorRun(LIST_CODE);
  assert.ok(editor.ok, editor.ok ? "" : editor.error.message);
  assert.equal(editor.trace.status, "completed");
  assert.equal(editor.trace.output, "0 4 5\n0 1 2 3 4 ");
  assert.ok(editor.trace.steps.some((step) =>
    step.heap.some((item) => item.typeName.includes("list<int>::node"))
  ), "list elements should appear as visualised heap nodes");
});

test("std::list iterators support increment, insert and erase", () => {
  const code = [
    "#include <iostream>",
    "#include <list>",
    "int main() {",
    "    std::list<int> values = {10, 30};",
    "    std::list<int>::iterator it = values.begin();",
    "    ++it;",
    "    values.insert(it, 20);",
    "    it = values.begin();",
    "    ++it;",
    "    ++it;",
    "    values.erase(it);",
    '    for (int value : values) std::cout << value << " ";',
    "    return 0;",
    "}"
  ].join("\n");
  const result = editorRun(code);
  assert.ok(result.ok, result.ok ? "" : result.error.message);
  assert.equal(result.trace.status, "completed");
  assert.equal(result.trace.output, "10 20 ");
});

test("the opt-in is limited to std::list and still requires its header", () => {
  const noHeader = editorRun("int main() { std::list<int> values; return 0; }");
  assert.equal(noHeader.ok, false);
  if (!noHeader.ok) assert.match(noHeader.error.message, /header is not included/);

  const vector = editorRun("#include <vector>\nint main() { std::vector<int> values; return 0; }");
  assert.equal(vector.ok, false, "stdList must not turn on vector or extended C++");
});
