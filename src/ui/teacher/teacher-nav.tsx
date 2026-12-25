"use client";
// The teacher area's own navigation, shown under the site header on every teacher page:
// one row of icon tabs, so every part of the workspace is one click away.
import { BookOpen, LayoutDashboard, Upload, Users } from "lucide-react";
import { cn } from "@/ui/utils";
import { usePendingRequests } from "./pending-requests";

export type TeacherSection = "workspace" | "classrooms" | "lesson" | "upload";

const ITEMS: { section: TeacherSection; href: string; label: string; Icon: typeof BookOpen }[] = [
  { section: "workspace", href: "/teacher", label: "Workspace", Icon: LayoutDashboard },
  { section: "classrooms", href: "/teacher/classroom", label: "Classrooms", Icon: Users },
  { section: "lesson", href: "/teacher/lessons/new", label: "New lesson", Icon: BookOpen },
  { section: "upload", href: "/teacher/materials/new", label: "Upload file", Icon: Upload },
];

export function TeacherNav({ current }: { current?: TeacherSection }) {
  const pending = usePendingRequests();
  return (
    <nav aria-label="Teacher workspace" className="sticky top-0 z-20 border-b border-card-border bg-card/95 backdrop-blur" data-teacher-nav>
      <ul className="mx-auto grid max-w-6xl grid-cols-4 gap-1 px-2 py-1.5 sm:flex sm:px-5 sm:py-2">
        {ITEMS.map(({ section, href, label, Icon }) => (
          <li key={section} className="relative min-w-0 sm:shrink-0">
            <a href={href} aria-current={current === section ? "page" : undefined} data-teacher-nav-item={section}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent sm:min-h-10 sm:flex-row sm:gap-2 sm:rounded-full sm:px-3.5 sm:text-sm",
                current === section ? "bg-accent text-on-accent" : "text-muted-foreground hover:bg-accent/10 hover:text-foreground",
              )}>
              <Icon size={16} aria-hidden />
              <span className="truncate">{label}</span>
              {section === "classrooms" && pending > 0 && (
                <span className={cn("rounded-full px-1.5 text-[11px] leading-5 max-sm:absolute max-sm:right-1 max-sm:top-0.5 max-sm:leading-4", current === section ? "bg-on-accent/20" : "bg-accent text-on-accent")} data-nav-pending>
                  {pending}<span className="sr-only"> waiting</span>
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
