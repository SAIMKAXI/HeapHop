import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { StudentSharedLesson } from "./student-shared-lesson";

export const dynamic = "force-dynamic";

export default async function StudentSharedLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") notFound();
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: lesson, error } = await (await serverSupabase()).from("teacher_lessons")
    .select("id, title, summary, code, program_input, checkpoints, shared_at")
    .eq("id", id).not("shared_at", "is", null).maybeSingle();
  if (error || !lesson) notFound();
  return <StudentSharedLesson lesson={lesson} />;
}
