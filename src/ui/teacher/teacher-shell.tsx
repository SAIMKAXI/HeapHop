"use client";
// The frame around every teacher page: the places in the workspace and, in the sidebar, each classroom.
import { BookOpen, FileText, House, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Waiting, WorkspaceShell } from "@/ui/site/workspace-shell";
import { sideLink, sideLinkOff, sideLinkOn } from "@/ui/styles";
import { cn } from "@/ui/utils";
import { useNavClassrooms } from "./teacher-nav-data";

export type TeacherSection = "home" | "lessons" | "files" | "classrooms";

const CREATE = { label: "New", links: [
  { href: "/teacher/lessons/new", label: "New lesson" },
  { href: "/teacher/materials/new", label: "Upload file" },
  { href: "/teacher/classroom/new", label: "New classroom" },
] };

export function TeacherShell({ current, classroomId, ...rest }: {
  current?: TeacherSection;
  /** The classroom being shown, marked in the sidebar. */
  classroomId?: string;
  width?: string;
  children: ReactNode;
} & { [data: `data-${string}`]: boolean }) {
  const classrooms = useNavClassrooms();
  const places = [
    { section: "home", href: "/teacher", label: "Home", Icon: House },
    { section: "lessons", href: "/teacher/lessons", label: "Lessons", Icon: BookOpen },
    { section: "files", href: "/teacher/materials", label: "Files", Icon: FileText },
    { section: "classrooms", href: "/teacher/classroom", label: "Classrooms", Icon: Users, waiting: classrooms.reduce((sum, c) => sum + c.pending, 0) },
  ];
  return <WorkspaceShell {...rest} label="Teacher workspace" page="teacher" places={places} create={CREATE}
    current={classroomId ? undefined : current} phoneCurrent={current}
    sidebarExtra={classrooms.length > 0 && <ul className="ml-5 mt-1 space-y-1 border-l border-card-border pl-2" aria-label="Your classrooms">
      {classrooms.map((c) => (
        <li key={c.id}>
          <a href={`/teacher/classroom/${c.id}`} data-nav-classroom={c.id} aria-current={classroomId === c.id ? "page" : undefined}
            className={cn(sideLink, classroomId === c.id ? sideLinkOn : sideLinkOff)}>
            <span className="truncate" title={c.name}>{c.name}</span>
            <Waiting count={c.pending} className="ml-auto shrink-0" />
          </a>
        </li>
      ))}
    </ul>} />;
}
