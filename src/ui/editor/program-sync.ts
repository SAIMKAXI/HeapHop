// Keeps the Editor's programs with the account. The browser's copy stays the one being edited, so
// typing never waits for the network and nothing is lost offline: this reads the account's
// programs when the Editor opens, and saves each change shortly after the typing stops.
import { useSyncExternalStore } from "react";
import { readSavedPrograms, type SavedProgram } from "@/core/saved-programs";
import { mergePrograms, needsSaving } from "./program-merge";
import { codeOf, openProgramsOf, snapshot, subscribe, titleOf, updateEditor } from "./snippet-store";

const ADDRESS = "/editor/programs";
/** A save goes out once the typing has stopped for this long. */
const QUIET_MS = 1500;
const RETRY_MS = 30_000;
/** Coming back to the page reads the account again, at most this often. */
const REREAD_MS = 60_000;
/** The most a browser sends while a page closes. */
const CLOSING_BYTES = 60_000;

/** off: not signed in here (the VS Code and standalone editors). waiting: kept in this browser for now. */
export type SyncStatus = "off" | "saving" | "saved" | "waiting" | "full";

let status: SyncStatus = "off";
const statusListeners = new Set<() => void>();
function setStatus(next: SyncStatus) {
  if (next === status) return;
  status = next;
  statusListeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore((l) => { statusListeners.add(l); return () => statusListeners.delete(l); }, () => status, () => "off");
}

const send = (method: "PUT" | "DELETE", body: string, closing = false) => fetch(ADDRESS, {
  method, body, keepalive: closing, headers: { "content-type": "application/json" }, redirect: "error",
});

const saveBody = (id: string) => {
  const state = snapshot();
  return { id, title: titleOf(state, id), code: codeOf(state, id), version: state.synced[id]?.version ?? null };
};
const unsaved = () => snapshot().snippets.map((s) => s.id).filter((id) => needsSaving(snapshot(), id));
const pending = () => snapshot().deleted.length > 0 || unsaved().length > 0;

async function readAccount(): Promise<SavedProgram[]> {
  const response = await fetch(ADDRESS, { redirect: "error" });
  const programs = response.ok ? readSavedPrograms(await response.json()) : undefined;
  if (!programs) throw new Error("The account's programs could not be read.");
  return programs;
}

/** Sends one program; false when the account holds a newer copy, which must be read first. */
async function saveOne(id: string): Promise<boolean> {
  const sent = saveBody(id);
  const response = await send("PUT", JSON.stringify(sent));
  if (response.status === 409) return false;
  if (response.status === 507) throw new Error("full");
  if (!response.ok) throw new Error("The program could not be saved.");
  const { version } = await response.json() as { version: number };
  updateEditor((s) => {
    // Deleted while the save was on its way: the account must forget it too.
    if (!s.snippets.some((x) => x.id === id)) return { ...s, deleted: [...s.deleted, id] };
    return { ...s, synced: { ...s.synced, [id]: { version, changed: titleOf(s, id) !== sent.title || codeOf(s, id) !== sent.code } } };
  });
  return true;
}

async function exchange(read: boolean) {
  let mustRead = read;
  // A second round is needed only when another device saved in between.
  for (let round = 0; round < 3; round++) {
    if (mustRead) {
      const programs = await readAccount();
      updateEditor((s) => mergePrograms(s, programs));
      mustRead = false;
    }
    for (const id of snapshot().deleted) {
      if (!(await send("DELETE", JSON.stringify({ id }))).ok) throw new Error("The program could not be deleted.");
      updateEditor((s) => ({ ...s, deleted: s.deleted.filter((x) => x !== id) }));
    }
    for (const id of unsaved()) {
      if (snapshot().snippets.some((s) => s.id === id) && !(await saveOne(id))) mustRead = true;
    }
    if (!mustRead) return;
  }
}

/** Starts keeping this account's programs in step; call the result to stop. */
export function startProgramSync(accountId: string): () => void {
  openProgramsOf(accountId);
  let stopped = false;
  let working = false;
  let wanted: { read: boolean } | null = null;
  let readOnce = false;
  let lastRead = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void run(false), ms); };
  async function run(read: boolean) {
    clearTimeout(timer);
    wanted = { read: read || (wanted?.read ?? false) };
    if (working) return;
    working = true;
    let retry = false;
    while (wanted) {
      const mustRead: boolean = wanted.read || !readOnce;
      wanted = null;
      if (pending()) setStatus("saving");
      try {
        await exchange(mustRead);
        if (mustRead) { readOnce = true; lastRead = Date.now(); }
        setStatus("saved");
      } catch (error) {
        retry = true;
        setStatus((error as Error).message === "full" ? "full" : "waiting");
      }
    }
    working = false;
    if (stopped) return;
    if (retry) later(RETRY_MS);
    else if (pending()) later(QUIET_MS);
  }

  const unsubscribe = subscribe(() => {
    if (!working && !stopped && pending()) { setStatus("saving"); later(QUIET_MS); }
  });
  const online = () => void run(true);
  const visibility = () => {
    if (document.visibilityState === "visible") {
      if (Date.now() - lastRead > REREAD_MS) void run(true);
      return;
    }
    if (pending() && !working) void run(false);
  };
  // The page is closing: send what is left without waiting for an answer. If it doesn't arrive,
  // the browser still has it and saves it next time.
  const closing = () => {
    if (!readOnce) return;
    let room = CLOSING_BYTES;
    for (const id of unsaved()) {
      const body = JSON.stringify(saveBody(id));
      room -= new Blob([body]).size;
      if (room < 0) return;
      void send("PUT", body, true).catch(() => undefined);
    }
  };
  window.addEventListener("online", online);
  window.addEventListener("pagehide", closing);
  document.addEventListener("visibilitychange", visibility);
  void run(true);

  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("online", online);
    window.removeEventListener("pagehide", closing);
    document.removeEventListener("visibilitychange", visibility);
    // Moving to another page of the site: this page's scripts keep running, so finish the save.
    if (pending()) void run(false);
  };
}
