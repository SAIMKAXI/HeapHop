import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { StudentClassroomView } from "./student-classroom-view";

export const dynamic = "force-dynamic";

type StudentTeacherClassroomRow = { classroom_id: string; classroom_name: string; teacher_id: string; teacher_name: string; teacher_university: string };
type StudentTeacherClassroom = { id: string; name: string; teacher_id: string; teacher_name: string; teacher_university: string };

export default async function StudentClassroomPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") notFound();
  const supabase = await serverSupabase();
  const { data: classroomRows, error: classroomError } = await supabase.rpc("student_teacher_classrooms");
  if (classroomError) notFound();
  const classrooms: StudentTeacherClassroom[] = ((classroomRows ?? []) as StudentTeacherClassroomRow[]).map((row) => ({
    id: row.classroom_id,
    name: row.classroom_name,
    teacher_id: row.teacher_id,
    teacher_name: row.teacher_name,
    teacher_university: row.teacher_university,
  }));
  let visible: { id: string; teacher_id: string; title: string; summary: string; topic: string; shared_at: string | null }[] = [];
  let visibleMaterials: { id: string; teacher_id: string; title: string; description: string; file_name: string; size_bytes: number; shared_at: string | null }[] = [];
  if (classrooms.length) {
    const [
      { data: lessonRows, error: lessonError },
      { data: materialRows, error: materialError },
    ] = await Promise.all([
      supabase.from("teacher_lessons").select("id, teacher_id, title, summary, topic, shared_at").not("shared_at", "is", null).order("shared_at", { ascending: false }),
      supabase.from("teacher_materials").select("id, teacher_id, title, description, file_name, size_bytes, shared_at").not("shared_at", "is", null).order("shared_at", { ascending: false }),
    ]);
    if (lessonError || materialError) notFound();
    const teachers = new Set<string>(classrooms.map((classroom) => classroom.teacher_id));
    visible = (lessonRows ?? []).filter((lesson) => teachers.has(lesson.teacher_id));
    visibleMaterials = (materialRows ?? []).filter((material) => teachers.has(material.teacher_id));
  }
  const query = await searchParams;
  const notice = query.joined === "1" ? "You joined the classroom."
    : query.error === "code" ? "That invite code is invalid or has expired."
    : query.error === "rate" ? "Too many join attempts. Try again later."
    : query.error ? "Could not join that classroom." : undefined;
  return <StudentClassroomView classrooms={classrooms ?? []} lessons={visible} materials={visibleMaterials} notice={notice} />;
}
