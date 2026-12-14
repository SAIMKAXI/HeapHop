// The lesson or example being shown is part of the address as a short code (?v=k3x9q2a, see
// core/share-code.ts), so it can be shared and the browser's back button leaves it, but the
// address doesn't spell out what it shows.
import { useMemo, useSyncExternalStore } from "react";
import { isShareCode, shareCode } from "@/core/share-code";

export interface Pick {
  kind: "lesson" | "example";
  id: string;
}

const NAVIGATED = "heaphop:navigate";

function subscribe(onChange: () => void) {
  addEventListener("popstate", onChange);
  addEventListener(NAVIGATED, onChange);
  return () => {
    removeEventListener("popstate", onChange);
    removeEventListener(NAVIGATED, onChange);
  };
}

/** A code from the address. Anything that isn't shaped like a code is ignored. */
export interface PickRef {
  code: string;
}

function parse(search: string): PickRef | null {
  const code = new URLSearchParams(search).get("v");
  return isShareCode(code) ? { code } : null;
}

/** What the address asks to show. Nothing while pre-rendering. */
export function usePick(): PickRef | null {
  const search = useSyncExternalStore(subscribe, () => location.search, () => "");
  return useMemo(() => parse(search), [search]);
}

export const hrefOf = (pick: Pick | PickRef) => `?v=${"code" in pick ? pick.code : shareCode(pick.kind, pick.id)}`;

/** Opens a lesson or example as a new history entry (one step deeper in Learn, see nav-history.ts). */
export function openPick(pick: Pick) {
  const hh = history.state?.hh;
  const deeper = hh && typeof hh.depth === "number" ? { hh: { depth: hh.depth + 1, home: !!hh.home } } : {};
  history.pushState({ heaphop: true, ...deeper }, "", hrefOf(pick));
  dispatchEvent(new Event(NAVIGATED));
}

/** Back to the list: the previous history entry, or a clean address after a shared link. */
export function backToList() {
  if (history.state?.heaphop) history.back();
  else {
    history.replaceState(history.state?.hh ? { hh: history.state.hh } : null, "", location.pathname);
    dispatchEvent(new Event(NAVIGATED));
  }
}
