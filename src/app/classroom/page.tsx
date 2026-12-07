import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { StudentClassroomView } from "./student-classroom-view";

export const dynamic = "force-dynamic";

export default async function StudentClassroomPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") notFound();
  const supabase = await serverSupabase();
  const { data: memberships, error } = await supabase.from("teacher_classroom_memberships")
    .select("classroom_id, joined_at").order("joined_at", { ascending: false });
  if (error) notFound();
  const ids = (memberships ?? []).map((m) => m.classroom_id);
  const [{ data: classrooms }, { data: lessons }] = ids.length ? await Promise.all([
    supabase.from("teacher_classrooms").select("id, name, teacher_id").in("id", ids),
    supabase.from("teacher_lessons").select("id, teacher_id, title, summary, topic, shared_at").not("shared_at", "is", null).order("shared_at", { ascending: false }),
  ]) : [{ data: [] }, { data: [] }];
  const teachers = new Set((classrooms ?? []).map((c) => c.teacher_id));
  const visible = (lessons ?? []).filter((lesson) => teachers.has(lesson.teacher_id));
  const query = await searchParams;
  const notice = query.joined === "1" ? "You joined the classroom."
    : query.error === "code" ? "That invite code is invalid or has expired."
    : query.error === "rate" ? "Too many join attempts. Try again later."
    : query.error ? "Could not join that classroom." : undefined;
  return <StudentClassroomView classrooms={classrooms ?? []} lessons={visible} notice={notice} />;
}
