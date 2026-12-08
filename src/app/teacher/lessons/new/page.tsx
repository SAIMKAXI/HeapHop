import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { TeacherLessonForm } from "../teacher-lesson-form";

export const metadata = { title: "New lesson draft" };

export default async function NewTeacherLessonPage() {
  const viewer = await requireViewer("/teacher/lessons/new");
  if (viewer.role !== "teacher") notFound();
  return <TeacherLessonForm />;
}
