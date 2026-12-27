// Bringing the programs in this browser and the ones kept with the account together.
// Nothing typed is ever dropped: when both sides changed the same program, both copies stay.
import type { SavedProgram } from "@/core/saved-programs";
import { codeOf, isUntouched, newProgramId, type EditorState } from "./snippet-store";

/** Whether this program holds something the account does not have yet. */
export function needsSaving(state: EditorState, id: string): boolean {
  const synced = state.synced[id];
  return synced ? synced.changed : !isUntouched(state, id);
}

/**
 * The state after reading the account's programs:
 *  - a program not changed here takes the account's copy, and goes if it was deleted elsewhere;
 *  - a program changed only here stays, to be saved;
 *  - a program changed on both sides becomes two: the account's, and a new one with this browser's code.
 */
export function mergePrograms(state: EditorState, account: SavedProgram[]): EditorState {
  const next: EditorState = { ...state, codes: { ...state.codes }, synced: {}, snippets: [] };
  const kept = account.filter((p) => !state.deleted.includes(p.id));
  const remote = new Map(kept.map((p) => [p.id, p]));
  const take = (p: SavedProgram) => {
    next.snippets.push({ id: p.id, title: p.title });
    next.codes[p.id] = p.code;
    next.synced[p.id] = { version: p.version, changed: false };
    remote.delete(p.id);
  };

  for (const local of state.snippets) {
    const { id } = local;
    const theirs = remote.get(id);
    const synced = state.synced[id];
    if (!theirs) {
      // Deleted on another device, or the starter of a computer used for the first time.
      const firstVisit = state.snippets.length === 1 && isUntouched(state, id) && kept.length > 0;
      const gone = synced ? !synced.changed : firstVisit;
      if (gone) { delete next.codes[id]; continue; }
      // Changed here after it was deleted there: kept, and saved as new.
      next.snippets.push(local);
      continue;
    }
    const same = theirs.title === local.title && theirs.code === codeOf(state, id);
    if (same || !needsSaving(state, id)) { take(theirs); continue; }
    if (synced?.version === theirs.version) {
      next.snippets.push(local);
      next.synced[id] = synced;
      remote.delete(id);
      continue;
    }
    const mine = codeOf(state, id);
    take(theirs);
    const copy = newProgramId(next);
    next.snippets.push({ id: copy, title: local.title });
    next.codes[copy] = mine;
    if (state.tab === id) next.tab = copy;
  }
  for (const p of [...remote.values()]) take(p);
  return next;
}
