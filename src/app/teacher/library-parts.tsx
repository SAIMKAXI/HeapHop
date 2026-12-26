"use client";
// Pieces shared by the Lessons and Files pages: the search and filters, and what every row has.
import { MoreHorizontal, Search, Share2 } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { ClassroomSummary } from "@/core/classrooms";
import { EVERYTHING, filterLibrary, type LibraryFilter, type LibraryItem, type LibrarySharing } from "@/core/library";
import { Popover } from "@/ui/site/popover";
import { field, floatingBox, iconButton, secondaryButton, smallButton } from "@/ui/styles";
import { cn } from "@/ui/utils";
import { ShareToggle } from "./share-toggle";

/** Item id -> the classrooms it is shared with. */
export type Shares = Map<string, Set<string>>;
type Sharing = { itemId: string; classrooms: ClassroomSummary[]; shares: Shares };

// Wide screens line the rows up in columns: title, topic, sharing, date, buttons.
export const libraryRow = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 lg:grid-cols-[minmax(0,1fr)_9rem_12rem_6rem_auto] lg:gap-x-4";
/** The cells between the title and the buttons: one line under the title on a phone. */
export const libraryCells = "col-start-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground lg:contents";
export const libraryActions = "relative col-start-2 row-span-2 row-start-1 flex items-center gap-2 lg:col-auto lg:row-auto";

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick}
    className={cn(smallButton, "min-h-10 lg:min-h-9", on ? "border-accent bg-accent/15 text-accent" : "text-muted-foreground")}>{children}</button>;
}

/** Search and filters above a list, and the rows that match them. */
export function LibraryList<T extends LibraryItem & { id: string }>({ items, noun, topics, children }: {
  items: T[]; noun: string; topics: readonly { value: string; label: string }[]; children: (item: T) => ReactNode;
}) {
  const [filter, setFilter] = useState<LibraryFilter>(EVERYTHING);
  const change = (part: Partial<LibraryFilter>) => setFilter((now) => ({ ...now, ...part }));
  const found = filterLibrary(items, filter);
  const shared = items.filter((item) => item.shared).length;
  const counts: [LibrarySharing, string, number][] = [["all", "All", items.length], ["shared", "Shared", shared], ["private", "Private", items.length - shared]];
  const used = topics.filter((topic) => items.some((item) => item.topic === topic.value));
  const select = cn(field, "w-auto min-w-0 max-sm:flex-1");
  return <>
    <div className="flex flex-wrap items-center gap-2" role="search">
      <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-56">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" value={filter.query} onChange={(e) => change({ query: e.target.value })} className={cn(field, "pl-9")}
          placeholder={`Search ${noun}`} aria-label={`Search ${noun}`} data-library-search />
      </div>
      <div className="flex gap-1.5" role="group" aria-label="Sharing">
        {counts.map(([value, label, count]) => <Pill key={value} on={filter.sharing === value} onClick={() => change({ sharing: value })}>{label} {count}</Pill>)}
      </div>
      <div className="flex basis-full gap-2 sm:basis-auto">
        {used.length > 1 && <select value={filter.topic} onChange={(e) => change({ topic: e.target.value })} aria-label="Topic" className={select} data-library-topic>
          <option value="">All topics</option>
          {used.map((topic) => <option key={topic.value} value={topic.value}>{topic.label}</option>)}
        </select>}
        <select value={filter.sort} onChange={(e) => change({ sort: e.target.value as LibraryFilter["sort"] })} aria-label="Sort by" className={select}>
          <option value="newest">Newest first</option>
          <option value="title">Title A to Z</option>
        </select>
      </div>
    </div>
    <p className="sr-only" role="status">{found.length} of {items.length} {noun} shown</p>
    {found.length ? <ul className="mt-3 divide-y divide-card-border" data-library-list>{found.map(children)}</ul>
      : <div className="mt-5 rounded-xl border border-dashed border-card-border px-4 py-8 text-center text-sm text-muted-foreground" data-library-empty>
        <p>No {noun} match.</p>
        <button type="button" className={`${secondaryButton} mt-3`} onClick={() => setFilter(EVERYTHING)}>Show all {noun}</button>
      </div>}
  </>;
}

export function SharedWith({ itemId, classrooms, shares }: Sharing) {
  const names = classrooms.filter((c) => shares.get(itemId)?.has(c.classroom_id)).map((c) => c.name);
  if (!names.length) return <span className="text-xs text-muted-foreground" data-shared-with>Private</span>;
  return <span className="flex min-w-0 flex-wrap gap-1" data-shared-with><span className="sr-only">Shared with </span>
    {names.map((name, i) => <span key={name} className="max-w-full truncate rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent" title={name}>{name}{i < names.length - 1 && <span className="sr-only">, </span>}</span>)}
  </span>;
}

/** The Share button of a row: a list of the classrooms, each with its own switch. */
export function ShareMenu({ kind, itemId, title, classrooms, shares }: Sharing & { kind: "lesson" | "material"; title: string }) {
  const active = classrooms.filter((c) => !c.archived_at);
  return (
    <Popover className="sm:relative" data-share-menu={itemId}>
      <summary className={cn(smallButton, "min-h-10 cursor-pointer list-none gap-1.5 max-sm:size-10 max-sm:justify-center max-sm:p-0 lg:min-h-9")} aria-label={`Share ${title}`}>
        <Share2 size={14} aria-hidden /><span className="max-sm:hidden">Share</span>
      </summary>
      <div className={cn(floatingBox, "right-0 mt-2 w-80 max-w-[calc(100vw-2.5rem)] border-card-border p-3")}>
        {active.length === 0 ? <p className="text-sm">You have no active classrooms. <Link href="/teacher/classroom" className="font-semibold text-accent hover:underline">Open Classrooms</Link></p> : (
          <ul className="divide-y divide-card-border">{active.map((c) => {
            const shared = shares.get(itemId)?.has(c.classroom_id) ?? false;
            return <li key={c.classroom_id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-share-classroom={c.classroom_id}>
              <span className="min-w-0 flex-1 text-sm"><span className="block break-words font-semibold">{c.name}</span>
                <span className="text-xs text-muted-foreground">{shared ? "Shared" : "Not shared"}</span></span>
              <ShareToggle kind={kind} itemId={itemId} classroomId={c.classroom_id} classroomName={c.name} shared={shared} />
            </li>;
          })}</ul>
        )}
      </div>
    </Popover>
  );
}

/** The "…" menu of a row, for what is needed less often. */
export function MoreMenu({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Popover className="sm:relative" data-more-menu>
      <summary className={cn(iconButton, "cursor-pointer list-none")} aria-label={`More actions for ${title}`}><MoreHorizontal size={16} aria-hidden /></summary>
      <div className={cn(floatingBox, "right-0 mt-2 w-64 border-card-border p-1.5", className)}>{children}</div>
    </Popover>
  );
}
