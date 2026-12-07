import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = {
  title: "Teacher workspace",
  description: "A private workspace for managing your own HeapHop teaching materials.",
};

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();
  return children;
}
