// The editor's state: the student's own programs, which one is open, and the code of
// each. Kept in localStorage so work survives a reload. A first visit starts with one
// program holding the starter code; after that the editor opens on the last program.
// On the website the programs are also kept with the account (program-sync.ts); this store
// remembers which of them the account has. Each account has its own place in localStorage, so
// two students who share a computer never see each other's programs.
//
// It is an external store read with useSyncExternalStore: the page is pre-rendered with
// the defaults, and the saved state is picked up right after hydration without an
// effect that calls setState.
import { useSyncExternalStore } from "react";
import { MAX_PROGRAM_TITLE, MAX_PROGRAMS, MAX_STORED_PROGRAMS, PROGRAM_ID } from "@/core/saved-programs";
import { MAX_SOURCE_CHARS } from "@/core/types";

interface Snippet {
  id: string;
  title: string;
}

export interface EditorState {
  /** Id of the open program ("my:1731831000000"). */
  tab: string;
  /** Edited code by program id. A program with no entry shows the starter code. */
  codes: Record<string, string>;
  /** Never empty: deleting the last program leaves a fresh one. */
  snippets: Snippet[];
  /** For each program the account has: the version last seen, and whether it changed here since. */
  synced: Record<string, { version: number; changed: boolean }>;
  /** Programs deleted here that the account still has. */
  deleted: string[];
}

const STORAGE_KEY = "heaphop.editor.v1";
const STARTER = "#include <iostream>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n";
const UNTITLED = "Untitled";
const FIRST: Snippet = { id: "my:first", title: "My program" };
const DEFAULT_STATE: EditorState = { tab: FIRST.id, codes: {}, snippets: [FIRST], synced: {}, deleted: [] };

export function codeOf(state: EditorState, tab = state.tab): string {
  return Object.hasOwn(state.codes, tab) ? state.codes[tab] : STARTER;
}

export function titleOf(state: EditorState, tab = state.tab): string {
  return state.snippets.find((s) => s.id === tab)?.title ?? FIRST.title;
}

/** A program nobody has written in or named: there is nothing in it to keep. */
export function isUntouched(state: EditorState, id: string): boolean {
  return codeOf(state, id) === STARTER && [FIRST.title, UNTITLED].includes(titleOf(state, id));
}

/** An id no program in this state uses. */
export function newProgramId(state: EditorState): string {
  let at = Date.now();
  while (state.snippets.some((s) => s.id === `my:${at}`) || state.deleted.includes(`my:${at}`)) at++;
  return `my:${at}`;
}

/** At least one program, an open tab that exists, and nothing kept for programs that are gone. */
function normalize(state: EditorState): EditorState {
  const snippets = state.snippets.length ? state.snippets : DEFAULT_STATE.snippets;
  const ids = new Set(state.snippets.map((s) => s.id));
  const present = <T>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)));
  return { tab: ids.has(state.tab) ? state.tab : snippets[snippets.length - 1].id, codes: present(state.codes), snippets, synced: present(state.synced), deleted: state.deleted };
}

// ---- the store --------------------------------------------------------------

const listeners = new Set<() => void>();
let current: EditorState | null = null;

/** Where this account's programs are; without an account (the standalone page), the plain key. */
let storageKey = STORAGE_KEY;

/**
 * Saved state, checked field by field. localStorage can be edited by anyone with the
 * browser's developer tools, so nothing read from it is trusted: wrong types are dropped,
 * sizes are capped, and anything unreadable starts fresh.
 */
export function fromSaved(raw: string | null): EditorState {
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? "null");
  } catch {
    return DEFAULT_STATE;
  }
  if (typeof saved !== "object" || saved === null) return DEFAULT_STATE;
  const { tab, codes, snippets, synced, deleted } = saved as Record<string, unknown>;
  if (typeof tab !== "string" || typeof codes !== "object" || codes === null || Array.isArray(codes) || !Array.isArray(snippets)) return DEFAULT_STATE;
  const kept: Snippet[] = [];
  for (const x of snippets) {
    if (kept.length >= MAX_STORED_PROGRAMS) break;
    if (typeof x !== "object" || x === null) continue;
    const { id, title } = x as Record<string, unknown>;
    if (typeof id !== "string" || !PROGRAM_ID.test(id) || kept.some((k) => k.id === id)) continue;
    kept.push({ id, title: typeof title === "string" && title.trim() ? title.slice(0, MAX_PROGRAM_TITLE) : FIRST.title });
  }
  const clean: Record<string, string> = {};
  for (const [id, code] of Object.entries(codes)) {
    if (typeof code === "string") clean[id] = code.slice(0, MAX_SOURCE_CHARS);
  }
  const known: EditorState["synced"] = {};
  for (const [id, entry] of Object.entries(typeof synced === "object" && synced !== null ? synced : {})) {
    const { version, changed } = (entry ?? {}) as Record<string, unknown>;
    if (Number.isInteger(version) && (version as number) >= 1) known[id] = { version: version as number, changed: changed !== false };
  }
  const removed = Array.isArray(deleted) ? deleted.filter((id): id is string => typeof id === "string" && PROGRAM_ID.test(id)).slice(0, MAX_STORED_PROGRAMS) : [];
  return normalize({ tab, codes: clean, snippets: kept, synced: known, deleted: removed });
}

function load(): EditorState {
  try {
    return fromSaved(localStorage.getItem(storageKey));
  } catch {
    // Storage blocked: start fresh.
    return DEFAULT_STATE;
  }
}

/**
 * Uses this account's own programs from now on. Programs written here before accounts had their
 * own place belong to the first account that opens the Editor in this browser.
 */
export function openProgramsOf(accountId: string) {
  const key = `${STORAGE_KEY}:${accountId}`;
  if (key === storageKey) return;
  storageKey = key;
  try {
    const earlier = localStorage.getItem(STORAGE_KEY);
    if (earlier !== null) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, earlier);
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage blocked or full: the earlier programs stay where they are.
  }
  current = load();
  listeners.forEach((l) => l());
}

/** Writes the state; when storage is full, keeps dropping the oldest snippets' code. */
function save(state: EditorState) {
  const codes = { ...state.codes };
  const synced = { ...state.synced };
  const oldestFirst = state.snippets.map((s) => s.id).filter((id) => id !== state.tab);
  for (;;) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...state, codes, synced }));
      return;
    } catch {
      const drop = oldestFirst.shift();
      if (drop === undefined) return; // nothing left to give up; keep working without saving
      delete codes[drop];
      // The starter now standing in for the dropped code must never replace the account's copy.
      if (synced[drop]) synced[drop] = { ...synced[drop], changed: false };
    }
  }
}

export function updateEditor(change: (state: EditorState) => EditorState) {
  const changed = change(snapshot());
  if (changed === current) return;
  const next = normalize(changed);
  current = next;
  save(next);
  listeners.forEach((l) => l());
}

export function snapshot(): EditorState {
  current ??= load();
  return current;
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEditorState(): EditorState {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_STATE);
}

// ---- actions ----------------------------------------------------------------

/** The account's copy of a changed program is out of date. */
const changed = (synced: EditorState["synced"], id: string) => (synced[id] ? { ...synced, [id]: { ...synced[id], changed: true } } : synced);

/** Edits the code of the open program. Code equal to the starter is not stored. */
export function setCode(code: string) {
  updateEditor((s) => {
    if (code === codeOf(s)) return s;
    const codes = { ...s.codes };
    if (code === STARTER) delete codes[s.tab];
    else codes[s.tab] = code;
    return { ...s, codes, synced: changed(s.synced, s.tab) };
  });
}

export function openTab(tab: string) {
  updateEditor((s) => (s.tab === tab ? s : { ...s, tab }));
}

/** Back to the starter code. */
export function resetTab() {
  setCode(STARTER);
}

/** Creates a program and opens it. At the limit it opens the current one again: nothing is dropped to make room. */
export function createSnippet(): string {
  const now = snapshot();
  if (now.snippets.length >= MAX_PROGRAMS) return now.tab;
  const id = newProgramId(now);
  updateEditor((s) => ({ ...s, tab: id, snippets: [...s.snippets, { id, title: UNTITLED }] }));
  return id;
}

export function renameSnippet(id: string, title: string) {
  const name = title.trim().slice(0, MAX_PROGRAM_TITLE) || UNTITLED;
  updateEditor((s) => (titleOf(s, id) === name ? s
    : { ...s, snippets: s.snippets.map((x) => (x.id === id ? { ...x, title: name } : x)), synced: changed(s.synced, id) }));
}

export function deleteSnippet(id: string) {
  updateEditor((s) => ({ ...s, snippets: s.snippets.filter((x) => x.id !== id), deleted: s.synced[id] ? [...s.deleted, id] : s.deleted }));
}

/**
 * Opens a program someone shared (a teacher's .cpp file) as one of the student's own programs.
 * Opening the same file again reuses its program instead of making a copy each time.
 */
export function openSharedProgram(title: string, code: string): string {
  const name = title.trim().slice(0, MAX_PROGRAM_TITLE) || "Shared program";
  const body = code.slice(0, MAX_SOURCE_CHARS);
  const now = snapshot();
  const existing = now.snippets.find((s) => s.title === name && codeOf(now, s.id) === body);
  if (existing) {
    openTab(existing.id);
    return existing.id;
  }
  // Never refused: the reader pressed "Open in the editor", so one more than the limit is fine.
  const id = newProgramId(now);
  updateEditor((s) => ({ ...s, tab: id, snippets: [...s.snippets, { id, title: name }], codes: { ...s.codes, [id]: body } }));
  return id;
}
