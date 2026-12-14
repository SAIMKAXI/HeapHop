"use client";
// Client pieces of the material viewer: a full-screen button for the reading area, and the
// hand-off that opens a shared C++ file in the editor.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Maximize2, Minimize2 } from "lucide-react";
import { openSharedProgram } from "@/ui/editor/snippet-store";

/** Wraps the reading area; the button shows it full screen (Esc leaves). */
export function FullScreenArea({ children, label }: { children: ReactNode; label: string }) {
  const area = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === area.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void area.current?.requestFullscreen?.();
  };
  return (
    <div ref={area} className="relative mt-5 flex flex-col overflow-hidden rounded-2xl border-2 border-card-border bg-card data-[full]:mt-0 data-[full]:h-dvh data-[full]:rounded-none data-[full]:border-0" data-full={full || undefined} data-viewer-area>
      <div className="flex items-center justify-between gap-3 border-b border-card-border px-4 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label} · read-only</span>
        <button type="button" onClick={toggle} data-fullscreen-toggle
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent">
          {full ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
          {full ? "Exit full screen" : "Full screen"}
        </button>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

/** Puts the shared program into the student's editor and opens it there. */
export function OpenInEditor({ title, code, auto }: { title: string; code: string; auto: boolean }) {
  const router = useRouter();
  const open = () => {
    openSharedProgram(title, code);
    router.push("/editor");
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- opens once, on arrival
  useEffect(() => { if (auto) open(); }, []);
  return (
    <button type="button" onClick={open} data-open-in-editor
      className="inline-flex min-h-10 items-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90">
      Open in the editor
    </button>
  );
}
