import { notFound } from "next/navigation";
import { teacherLesson } from "@/server/queries/lessons";
import { requireViewer } from "@/server/session";
import { isUuid } from "@/server/validate";
import { TeacherLessonForm } from "../../teacher-lesson-form";

export const dynamic = "force-dynamic";

export default async function EditTeacherLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();

  const { id } = await params;
  if (!isUuid(id)) notFound();

  const lesson = await teacherLesson(id);
  if (!lesson) notFound();

  return <TeacherLessonForm lesson={lesson} />;
}
