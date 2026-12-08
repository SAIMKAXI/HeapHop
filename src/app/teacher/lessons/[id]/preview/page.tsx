import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";
import type { TeacherLessonRecord } from "@/core/teacher-lessons";
import { TeacherLessonPreview } from "../../teacher-lesson-preview";

export const dynamic = "force-dynamic";

export default async function PreviewTeacherLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();

  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: lesson, error } = await (await serverSupabase())
    .from("teacher_lessons")
    .select("id, title, summary, topic, code, program_input, checkpoints, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (error || !lesson) {
    if (error) console.warn("[teacher] lesson-preview-read: " + (error.code ?? "error"));
    notFound();
  }

  return <TeacherLessonPreview lesson={lesson as TeacherLessonRecord} />;
}
