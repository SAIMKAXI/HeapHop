<<<<<<< HEAD
import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/ui/site/live-refresh";
=======
import { LiveRefresh } from "@/app/_parts/live-refresh";
>>>>>>> fix/broken-features
import { notFound } from "next/navigation";
import { MAX_CLASSROOM_STUDENTS, MAX_JOIN_REQUESTS, MAX_STUDENT_CLASSROOMS, REJECTION_WAIT_HOURS } from "@/core/classrooms";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { StudentClassroomView, type StudentClassroom, type StudentLesson, type StudentMaterial, type PendingRequest } from "./student-classroom-view";

export const dynamic = "force-dynamic";

type ClassroomRow = { classroom_id: string; classroom_name: string; teacher_id: string; teacher_name: string; teacher_university: string; archived_at: string | null };

const NOTICES: Record<string, { kind: "ok" | "error"; text: string }> = {
  requested: { kind: "ok", text: "Request sent. You'll see the classroom here once your teacher approves it." },
  already: { kind: "ok", text: "You're already enrolled in that classroom." },
  cancelled: { kind: "ok", text: "Join request cancelled." },
};
const ERRORS: Record<string, string> = {
  code: "That join code is invalid, has expired, or belongs to an archived classroom.",
  busy: "That classroom has too many pending requests. Ask your teacher to review them first.",
  full: `That classroom is full: it already has ${MAX_CLASSROOM_STUDENTS} students.`,
  three: `You're already in ${MAX_STUDENT_CLASSROOMS} classrooms, the most at one time. You can join another once one of them is archived or you leave one.`,
  attempts: `You've used all ${MAX_JOIN_REQUESTS} requests for that classroom. Ask your teacher in person.`,
  wait: `Your last request to that classroom was rejected. You can ask again ${REJECTION_WAIT_HOURS} hours after the rejection.`,
  rate: "Too many attempts. Try again later.",
  role: "Only student accounts can join classrooms.",
};

export default async function StudentClassroomPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") notFound();
  const supabase = await serverSupabase();
  const [classroomResult, pendingResult] = await Promise.all([
    supabase.rpc("student_teacher_classrooms"),
    supabase.rpc("student_pending_join_requests"),
  ]);
  if (classroomResult.error || pendingResult.error) notFound();
  const classrooms: StudentClassroom[] = ((classroomResult.data ?? []) as ClassroomRow[]).map((row) => ({
    id: row.classroom_id, name: row.classroom_name, teacherName: row.teacher_name,
    teacherUniversity: row.teacher_university, archived: Boolean(row.archived_at),
  }));

  let lessons: StudentLesson[] = [];
  let materials: StudentMaterial[] = [];
  if (classrooms.length) {
    // RLS returns only items shared with classrooms this student belongs to, and only those share rows.
    const [lessonRows, materialRows, lessonShares, materialShares] = await Promise.all([
      supabase.from("teacher_lessons").select("id, title, summary").not("shared_at", "is", null),
      supabase.from("teacher_materials").select("id, title, description, file_name, size_bytes").not("shared_at", "is", null),
      supabase.from("teacher_classroom_lesson_shares").select("classroom_id, lesson_id, shared_at").order("shared_at", { ascending: false }),
      supabase.from("teacher_classroom_material_shares").select("classroom_id, material_id, shared_at").order("shared_at", { ascending: false }),
    ]);
    if (lessonRows.error || materialRows.error || lessonShares.error || materialShares.error) notFound();
    const lessonById = new Map((lessonRows.data ?? []).map((row) => [row.id as string, row]));
    const materialById = new Map((materialRows.data ?? []).map((row) => [row.id as string, row]));
    lessons = (lessonShares.data ?? []).flatMap((share) => {
      const lesson = lessonById.get(share.lesson_id as string);
      return lesson ? [{ classroomId: share.classroom_id as string, id: lesson.id, title: lesson.title, summary: lesson.summary ?? "" }] : [];
    });
    materials = (materialShares.data ?? []).flatMap((share) => {
      const material = materialById.get(share.material_id as string);
      return material ? [{ classroomId: share.classroom_id as string, id: material.id, title: material.title,
        description: material.description ?? "", fileName: material.file_name, sizeBytes: material.size_bytes }] : [];
    });
  }

  const pending = ((pendingResult.data ?? []) as PendingRequest[]);
  const query = await searchParams;
  const { ok: noticeKey, error: errorKey } = noticeParts(readNotice(query.n));
  const notice = noticeKey && Object.hasOwn(NOTICES, noticeKey) ? NOTICES[noticeKey] : errorKey ? { kind: "error" as const, text: ERRORS[errorKey] ?? "That classroom action could not be completed." } : undefined;
  return <><LiveRefresh /><ForgetNotice /><StudentClassroomView classrooms={classrooms} pending={pending} lessons={lessons} materials={materials} notice={notice} /></>;
}
