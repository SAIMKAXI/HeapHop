import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { navClassrooms } from "@/server/queries/classrooms";
import { requireViewer } from "@/server/session";
import { TeacherNavData } from "@/ui/teacher/teacher-nav-data";

export const metadata: Metadata = {
  title: { default: "Teacher workspace", template: "%s | HeapHop" },
  description: "A private workspace for managing your own HeapHop teaching materials.",
};

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();
  return <TeacherNavData classrooms={await navClassrooms()}>{children}</TeacherNavData>;
}
