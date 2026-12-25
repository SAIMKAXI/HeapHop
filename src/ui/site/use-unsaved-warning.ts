"use client";
// While `unsaved` is true, the browser asks before the page is left, reloaded or closed.
// It covers full page loads, which is how this site's links work; a move made inside the app
// router (router.push) does not trigger it.
import { useEffect } from "react";

export function useUnsavedWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);
}
