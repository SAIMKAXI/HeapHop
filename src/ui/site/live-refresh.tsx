"use client";
// Keeps a page's server data fresh without a reload: re-fetches it every `seconds` while the tab
// is visible, and as soon as the visitor comes back to the tab. It waits while someone is typing
// in a form, so nothing they are entering is disturbed.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function LiveRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const typing = () => {
      const el = document.activeElement;
      return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
    };
    const refresh = () => { if (document.visibilityState === "visible" && !typing()) router.refresh(); };
    const timer = window.setInterval(refresh, seconds * 1000);
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, [router, seconds]);
  return null;
}
