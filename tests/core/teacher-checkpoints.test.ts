import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "../../src/core/interpreter";
import { checkCheckpoint, checkpointRows, followCode, inRunOrder, newCheckpoint, type CheckpointRow } from "../../src/core/teacher-checkpoints";
import { TraceModel } from "../../src/core/trace";

const CODE = [
  "struct Node { int data; Node* next; };", // 1
  "int main() {", //                           2
  "  Node* head = nullptr;", //                3
  "  for (int i = 0; i < 3; i++) {", //        4
  "    Node* n = new Node();", //              5
  "    n->next = head;", //                    6
  "    head = n;", //                          7
  "  }", //                                    8
  "  if (!head) {", //                         9
  "    head = nullptr;", //                    10
  "  }", //                                    11
  "  int total = 0;", //                       12
  "  return 0;", //                            13
  "}",
].join("\n");
const model = () => { const r = run(CODE); assert.ok(r.ok); return new TraceModel(r.trace); };
const at = (...places: [number, number?, string?][]): CheckpointRow[] =>
  places.map(([line, occurrence = 1, predict = ""], id) => ({ id, line: String(line), occurrence: String(occurrence), title: "", text: "x", predict }));
const lines = (rows: CheckpointRow[]) => rows.map((r) => r.line).join();
const edit = (rows: CheckpointRow[], change: (code: string[]) => void, code = CODE) => {
  const next = code.split("\n");
  change(next);
  return { rows: followCode(rows, code, next.join("\n")), code: next.join("\n") };
};

test("checkpoints follow their lines when lines are added, removed or changed", () => {
  const rows = at([3], [7], [12]);
  assert.equal(lines(edit(rows, (c) => c.splice(4, 0, "    // new", "")).rows), "3,9,14");
  assert.equal(lines(edit(rows, (c) => c.splice(4, 2)).rows), "3,5,10");
  assert.equal(lines(edit(rows, (c) => { c[6] = "    head = n; // moved"; }).rows), "3,7,12");
  assert.equal(followCode(rows, CODE, CODE + "\n// end")[2], rows[2], "an edit below leaves them alone");
});

test("a line that is cut and pasted elsewhere takes its checkpoint along", () => {
  const cut = edit(at([7], [12]), (c) => c.splice(11, 1));
  assert.equal(lines(cut.rows), "7,12", "its place is kept meanwhile");
  assert.equal(lines(edit(cut.rows, (c) => c.splice(2, 0, "  int total = 0;"), cut.code).rows), "8,3");
  assert.equal(lines(followCode(at([12]), CODE, "")), "1", "never outside the program");
});

test("a new checkpoint takes the first free run of its line, and a lesson holds 30", () => {
  assert.equal(newCheckpoint([], 5)?.occurrence, "1");
  const added = newCheckpoint(at([5], [5, 3], [6]), 5);
  assert.equal(added?.occurrence, "2");
  assert.equal(added?.id, 3);
  assert.equal(newCheckpoint(at(...Array.from({ length: 30 }, (_, i): [number, number] => [5, i + 1])), 6), null);
});

test("a checkpoint is checked against the run", () => {
  const check = (...place: [number, number?, string?]) => checkCheckpoint(at(place)[0], model());
  assert.deepEqual(check(7), { runs: 3, pointers: ["head", "n"], problem: "" }, "the pointer that moves comes first");
  assert.match(check(10).problem, /Line 10 never runs/);
  assert.match(check(7, 4).problem, /only 3 times/);
  assert.match(check(12, 1, "total").problem, /total does not point to a node/);
  assert.equal(check(7, 2, "head").problem, "");
});

test("checkpoints are put in the order the program reaches them; one it never reaches stays put", () => {
  assert.equal(lines(inRunOrder(at([12], [10], [7], [3]), model())), "3,10,7,12");
  const loop = inRunOrder(at([5, 2], [7], [5]), model());
  assert.deepEqual(loop.map((r) => [r.line, r.occurrence].join("#")), ["5#1", "7#1", "5#2"]);
  // A question stops before its line, at the same step as the line above.
  assert.equal(lines(inRunOrder(at([7, 1, "head"], [6]), model())), "6,7");
  const sorted = at([3], [7]);
  assert.equal(inRunOrder(sorted, model()), sorted);
});

test("a saved lesson's checkpoints become rows", () => {
  assert.deepEqual(checkpointRows([{ line: 4, text: "Look." }]), [{ id: 0, line: "4", occurrence: "1", title: "", text: "Look.", predict: "" }]);
});
