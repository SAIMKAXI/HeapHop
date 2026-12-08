import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { TeacherClassroomView } from "./teacher-classroom-view";

export const dynamic = "force-dynamic";

export default async function TeacherClassroomPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") notFound();
  const supabase = await serverSupabase();
  const [{ data: classroom }, { data: inviteCode, error: codeError }, { data: members }, { data: lessons }, { data: materials }] = await Promise.all([
    supabase.from("teacher_classrooms").select("id, name, created_at").eq("teacher_id", viewer.id).maybeSingle(),
    supabase.rpc("teacher_classroom_invite_code"),
    supabase.from("teacher_classroom_memberships").select("student_id, joined_at").order("joined_at", { ascending: false }),
    supabase.from("teacher_lessons").select("id, title, shared_at").order("updated_at", { ascending: false }),
    supabase.from("teacher_materials").select("id, title, file_name, shared_at, size_bytes").order("created_at", { ascending: false }),
  ]);
  if (!classroom || codeError) notFound();
  const query = await searchParams;
  const notice = query.rotated === "1" ? "Classroom invite code rotated. Share the new code with students."
    : query.joined === "1" ? "Classroom settings updated."
    : query.updated === "1" ? "Lesson sharing updated."
    : query.error ? "That classroom change could not be completed."
    : undefined;
  return <TeacherClassroomView name={classroom.name} inviteCode={String(inviteCode ?? "")}
    members={members ?? []} lessons={lessons ?? []} materials={materials ?? []} notice={notice} />;
}
