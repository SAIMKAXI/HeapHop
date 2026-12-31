"use client";
// Settings keep the reader where they were: staff stay in their workspace's frame, everyone else
// gets the site header. Staff who must still set up two-factor sign-in can't open the workspace,
// so they get the header too, until they leave the page: changing the frame under them would
// lose the recovery codes, which are shown only once.
import { useState, type ReactNode } from "react";
import { AdminShell } from "@/ui/admin/admin-shell";
import { AppHeader } from "@/ui/site/app-header";
import { TeacherNavData, type NavClassroom } from "@/ui/teacher/teacher-nav-data";
import { TeacherShell } from "@/ui/teacher/teacher-shell";

export type AccountWorkspace = { kind: "teacher"; classrooms: NavClassroom[] } | { kind: "admin"; toReview: number };

export function AccountFrame({ workspace, children }: { workspace: AccountWorkspace | null; children: ReactNode }) {
  const [opened] = useState(workspace?.kind);
  if (opened === "teacher" && workspace?.kind === "teacher") {
    return <TeacherNavData classrooms={workspace.classrooms}><TeacherShell>{children}</TeacherShell></TeacherNavData>;
  }
  if (opened === "admin" && workspace?.kind === "admin") return <AdminShell toReview={workspace.toReview}>{children}</AdminShell>;
  return <div className="flex min-h-dvh flex-col bg-background">
    <AppHeader />
    <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-10">{children}</main>
  </div>;
}
