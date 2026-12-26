"use client";
// The parts of a classroom page, one at a time. The open tab is kept in the address (#shared), so
// a reload, a bookmark or the browser's Back button from a preview returns to it.
import { useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/ui/utils";

export interface ClassroomTab { id: string; label: string; count?: number; content: ReactNode }

const watchAddress = (changed: () => void) => {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
};

export function ClassroomTabs({ tabs }: { tabs: ClassroomTab[] }) {
  const list = useRef<HTMLDivElement>(null);
  const hash = useSyncExternalStore(watchAddress, () => location.hash.slice(1), () => "");
  const open = tabs.find((tab) => tab.id === hash) ?? tabs[0];
  const show = (id: string) => {
    history.replaceState(history.state, "", `#${id}`);
    dispatchEvent(new HashChangeEvent("hashchange")); // replaceState doesn't announce itself
  };
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (tabs.indexOf(open) + step + tabs.length) % tabs.length;
    show(tabs[next].id);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };
  return <>
    <div ref={list} role="tablist" aria-label="Classroom" onKeyDown={keys} className="mb-4 flex gap-1 overflow-x-auto border-b border-card-border">
      {tabs.map((tab) => {
        const on = tab === open;
        return <button key={tab.id} type="button" role="tab" id={`tab-${tab.id}`} aria-selected={on} aria-controls={`panel-${tab.id}`} tabIndex={on ? 0 : -1}
          onClick={() => show(tab.id)} data-classroom-tab={tab.id}
          className={cn("flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-4",
            on ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {tab.label}
          {Boolean(tab.count) && <span className="rounded-full bg-accent px-1.5 text-[11px] leading-5 text-on-accent">{tab.count}<span className="sr-only"> waiting</span></span>}
        </button>;
      })}
    </div>
    {tabs.map((tab) => <div key={tab.id} role="tabpanel" id={`panel-${tab.id}`} aria-labelledby={`tab-${tab.id}`} hidden={tab !== open}>{tab.content}</div>)}
  </>;
}
