// Programs in this browser meeting the ones kept with the account.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SavedProgram } from "../../src/core/saved-programs";
import { mergePrograms, needsSaving } from "../../src/ui/editor/program-merge";
import { codeOf, fromSaved, type EditorState } from "../../src/ui/editor/snippet-store";

type Local = { id: string; title?: string; code?: string; version?: number; changed?: boolean };
const state = (programs: Local[], deleted: string[] = [], tab = programs[0]?.id): EditorState => ({
  tab, deleted,
  snippets: programs.map((p) => ({ id: p.id, title: p.title ?? "P" })),
  codes: Object.fromEntries(programs.filter((p) => p.code !== undefined).map((p) => [p.id, p.code as string])),
  synced: Object.fromEntries(programs.filter((p) => p.version).map((p) => [p.id, { version: p.version as number, changed: p.changed ?? false }])),
});
const account = (id: string, code: string, version = 1, title = "P"): SavedProgram => ({ id, title, code, version });
const shown = (s: EditorState) => s.snippets.map((x) => `${x.title}: ${codeOf(s, x.id)}`);

test("a new computer opens the account's programs in place of its untouched starter", () => {
  const merged = mergePrograms(fromSaved(null), [account("my:1", "one"), account("my:first", "first")]);
  assert.deepEqual(shown(merged).sort(), ["P: first", "P: one"]);
  assert.ok(merged.snippets.every((s) => !needsSaving(merged, s.id)));
});

test("programs written before accounts kept them are saved, and an untouched starter is not", () => {
  const merged = mergePrograms(state([{ id: "my:1", code: "mine" }]), []);
  assert.deepEqual(shown(merged), ["P: mine"]);
  assert.ok(needsSaving(merged, "my:1"));
  const fresh = mergePrograms(fromSaved(null), []);
  assert.equal(fresh.snippets.length, 1);
  assert.ok(!needsSaving(fresh, fresh.snippets[0].id));
});

test("the same id on two computers with different code keeps both programs", () => {
  const merged = mergePrograms(state([{ id: "my:first", title: "My program", code: "lab" }]), [account("my:first", "home", 4, "My program")]);
  assert.deepEqual(shown(merged), ["My program: home", "My program: lab"]);
  assert.equal(codeOf(merged), "lab", "the program that was open stays open");
  assert.ok(needsSaving(merged, merged.tab));
});

test("a change made elsewhere arrives; a change made here waits to be saved over the same version", () => {
  const merged = mergePrograms(state([{ id: "my:1", code: "old", version: 1 }, { id: "my:2", code: "edited", version: 1, changed: true }]), [account("my:1", "new", 2), account("my:2", "before")]);
  assert.deepEqual(shown(merged), ["P: new", "P: edited"]);
  assert.deepEqual(merged.synced, { "my:1": { version: 2, changed: false }, "my:2": { version: 1, changed: true } });
});

test("changes on both sides keep both copies, unless they are the same", () => {
  const both = mergePrograms(state([{ id: "my:1", code: "here", version: 1, changed: true }]), [account("my:1", "there", 2)]);
  assert.deepEqual(shown(both), ["P: there", "P: here"]);
  // The last save arrived but its answer didn't.
  const same = mergePrograms(state([{ id: "my:1", code: "x", version: 1, changed: true }]), [account("my:1", "x", 2)]);
  assert.deepEqual(same.synced, { "my:1": { version: 2, changed: false } });
  assert.equal(same.snippets.length, 1);
});

test("deletions travel both ways, but never take unsaved work with them", () => {
  const merged = mergePrograms(state([{ id: "my:gone", code: "a", version: 1 }, { id: "my:edited", code: "b", version: 1, changed: true }], ["my:removed"]), [account("my:removed", "r")]);
  assert.deepEqual(merged.snippets.map((s) => s.id), ["my:edited"]);
  assert.ok(needsSaving(merged, "my:edited"));
});
