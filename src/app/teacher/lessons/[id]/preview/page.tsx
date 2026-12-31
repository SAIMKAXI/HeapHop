import { notFound } from "next/navigation";
import { teacherLesson } from "@/server/queries/lessons";
import { requireViewer } from "@/server/session";
import { isUuid } from "@/server/validate";
import { TeacherLessonPreview } from "../../teacher-lesson-preview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lesson preview" };

export default async function PreviewTeacherLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();

  const { id } = await params;
  if (!isUuid(id)) notFound();

  const lesson = await teacherLesson(id);
  if (!lesson) notFound();

  return <TeacherLessonPreview lesson={lesson} />;
}
