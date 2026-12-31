import { notFound } from "next/navigation";
import { sharedLesson } from "@/server/queries/lessons";
import { requireViewer } from "@/server/session";
import { isUuid } from "@/server/validate";
import { StudentSharedLesson } from "./student-shared-lesson";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared lesson" };

export default async function StudentSharedLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") notFound();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const lesson = await sharedLesson(id);
  if (!lesson) notFound();
  return <StudentSharedLesson lesson={lesson} />;
}
