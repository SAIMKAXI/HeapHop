"use client";
// The frame around every teacher page. On a wide screen a sidebar lists the places in the
// workspace and each classroom; on phones and tablets the site header stays on top and the same
// places sit in a bar at the bottom, in reach of a thumb. "New" creates anything from anywhere.
import { BookOpen, FileText, House, Plus, Users } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { AppHeader } from "@/ui/site/app-header";
import { NAV_LINKS } from "@/ui/site/links";
import { Logo } from "@/ui/site/logo";
import { Popover } from "@/ui/site/popover";
import { ProfileMenu } from "@/ui/site/profile-menu";
import { floatingBox, menuItem, primaryButton } from "@/ui/styles";
import { ThemeToggle } from "@/ui/theme-toggle";
import { cn } from "@/ui/utils";
import { useNavClassrooms } from "./teacher-nav-data";

export type TeacherSection = "home" | "lessons" | "files" | "classrooms";

const PLACES: { section: TeacherSection; href: string; label: string; Icon: typeof BookOpen }[] = [
  { section: "home", href: "/teacher", label: "Home", Icon: House },
  { section: "lessons", href: "/teacher/lessons", label: "Lessons", Icon: BookOpen },
  { section: "files", href: "/teacher/materials", label: "Files", Icon: FileText },
  { section: "classrooms", href: "/teacher/classroom", label: "Classrooms", Icon: Users },
];
const CREATE = [
  { href: "/teacher/lessons/new", label: "New lesson" },
  { href: "/teacher/materials/new", label: "Upload file" },
  { href: "/teacher/classroom#new", label: "New classroom" },
];

const focusRing = "focus-visible:outline-2 focus-visible:outline-accent";
const sideLink = `flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors ${focusRing}`;
const quiet = "text-muted-foreground hover:bg-card-border/40 hover:text-foreground";
const chosen = "bg-accent/15 font-semibold text-accent";

function Waiting({ count, className, ...rest }: { count: number } & ComponentProps<"span">) {
  if (!count) return null;
  return <span {...rest} className={cn("rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-on-accent", className)}>{count}<span className="sr-only"> waiting</span></span>;
}

function CreateLinks({ className }: { className: string }) {
  return <div className={cn(floatingBox, "border-card-border p-1.5", className)}>
    {CREATE.map((item) => <a key={item.href} href={item.href} className={menuItem}
      // The classroom form can be on this very page, where the link only scrolls.
      onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>{item.label}</a>)}
  </div>;
}

function Sidebar({ current, classroomId }: { current?: TeacherSection; classroomId?: string }) {
  const classrooms = useNavClassrooms();
  const waiting = classrooms.reduce((sum, c) => sum + c.pending, 0);
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-4 border-r border-card-border bg-header p-4 lg:flex" data-teacher-sidebar>
      <div className="flex items-center gap-1.5">
        <a href="/" className={cn("mr-auto flex min-h-10 items-center gap-2 rounded text-lg font-bold", focusRing)}><Logo />HeapHop</a>
        <ThemeToggle />
        <ProfileMenu admin={false} />
      </div>
      <Popover className="relative" data-create-menu>
        <summary className={cn(primaryButton, "w-full cursor-pointer list-none gap-2")}><Plus size={16} aria-hidden /> New</summary>
        <CreateLinks className="inset-x-0 mt-2" />
      </Popover>
      <nav aria-label="Teacher workspace" className="min-h-0 flex-1 overflow-y-auto" data-teacher-nav>
        <ul className="space-y-1">
          {PLACES.map(({ section, href, label, Icon }) => {
            const here = current === section && !classroomId;
            return <li key={section}>
              <a href={href} data-teacher-nav-item={section} aria-current={here ? "page" : undefined} className={cn(sideLink, here ? chosen : quiet)}>
                <Icon size={16} aria-hidden />{label}
                {section === "classrooms" && <Waiting count={waiting} className="ml-auto" data-nav-pending />}
              </a>
            </li>;
          })}
        </ul>
        {classrooms.length > 0 && <ul className="ml-5 mt-1 space-y-1 border-l border-card-border pl-2" aria-label="Your classrooms">
          {classrooms.map((c) => (
            <li key={c.id}>
              <a href={`/teacher/classroom/${c.id}`} data-nav-classroom={c.id} aria-current={classroomId === c.id ? "page" : undefined}
                className={cn(sideLink, classroomId === c.id ? chosen : quiet)}>
                <span className="truncate" title={c.name}>{c.name}</span>
                <Waiting count={c.pending} className="ml-auto shrink-0" />
              </a>
            </li>
          ))}
        </ul>}
      </nav>
      <nav aria-label="Site" className="flex justify-between border-t border-card-border pt-3">
        {NAV_LINKS.map((link) => <a key={link.page} href={link.href} className={cn("rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors", quiet, focusRing)}>{link.label}</a>)}
      </nav>
    </aside>
  );
}

function BottomBar({ current }: { current?: TeacherSection }) {
  const waiting = useNavClassrooms().reduce((sum, c) => sum + c.pending, 0);
  const cell = `flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${focusRing}`;
  const place = ({ section, href, label, Icon }: (typeof PLACES)[number]) => (
    <li key={section} className="relative min-w-0">
      <a href={href} aria-current={current === section ? "page" : undefined} data-bottom-nav-item={section}
        className={cn(cell, current === section ? "text-accent" : "text-muted-foreground")}>
        <Icon size={20} aria-hidden /><span>{label}</span>
      </a>
      {section === "classrooms" && <Waiting count={waiting} className="pointer-events-none absolute left-1/2 top-1 ml-1.5 leading-4" />}
    </li>
  );
  return (
    <nav aria-label="Teacher workspace" className="fixed inset-x-0 bottom-0 z-30 border-t border-card-border bg-header pb-[env(safe-area-inset-bottom)] lg:hidden" data-teacher-bottom-nav>
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {PLACES.slice(0, 2).map(place)}
        <li>
          <Popover className="relative">
            <summary className={cn(cell, "cursor-pointer list-none text-foreground")}>
              <span className="flex size-6 items-center justify-center rounded-full bg-accent text-on-accent"><Plus size={16} aria-hidden /></span>New
            </summary>
            <CreateLinks className="bottom-full left-1/2 mb-2 w-52 -translate-x-1/2" />
          </Popover>
        </li>
        {PLACES.slice(2).map(place)}
      </ul>
    </nav>
  );
}

export function TeacherShell({ current, classroomId, width = "max-w-6xl", children, ...rest }: {
  current?: TeacherSection;
  /** The classroom being shown, marked in the sidebar. */
  classroomId?: string;
  /** The widest the page's content may be. */
  width?: string;
  children: ReactNode;
} & { [data: `data-${string}`]: boolean }) {
  return (
    // In-place messages float above the bottom bar, or at the right where they don't cover a form's
    // buttons (see InPlaceNotices); the space under the page lets it scroll clear of both.
    <div className="bg-background bg-[radial-gradient(60rem_26rem_at_85%_0,color-mix(in_srgb,var(--accent)_10%,transparent),transparent)] bg-no-repeat max-lg:[--notice-bottom:5rem] lg:flex lg:[--notice-side:flex-end]" {...rest}>
      <div className="lg:hidden"><AppHeader current="teacher" /></div>
      <Sidebar current={current} classroomId={classroomId} />
      <main className={cn("mx-auto min-h-dvh w-full min-w-0 flex-1 px-5 pb-28 pt-8 sm:pt-10 lg:px-8", width)}>{children}</main>
      <BottomBar current={current} />
    </div>
  );
}
