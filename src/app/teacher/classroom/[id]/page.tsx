<<<<<<< HEAD
import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/ui/site/live-refresh";
=======
import { LiveRefresh } from "@/app/_parts/live-refresh";
>>>>>>> fix/broken-features
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";
import { classroomErrorMessage } from "@/core/classrooms";
import { TeacherClassroomDetailView, type ClassroomSummary } from "../teacher-classroom-view";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, string> = {
  created: "Classroom created. Share its join code with your students.",
  renamed: "Classroom renamed.",
  rotated: "Join code changed. The previous code no longer works.",
  archived: "Classroom archived. It is now read-only.",
  restored: "Classroom restored.",
  approved: "Request approved. The student is now enrolled.",
  rejected: "Request rejected.",
  removed: "Student removed from this classroom.",
  updated: "Sharing updated.",
};

export default async function TeacherClassroomPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") notFound();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await serverSupabase();
  const [overview, rosters, requests, lessons, materials, lessonShares, materialShares] = await Promise.all([
    supabase.rpc("teacher_classrooms_overview"),
    supabase.rpc("teacher_classroom_rosters"),
    supabase.rpc("teacher_pending_join_requests"),
    supabase.from("teacher_lessons").select("id, title").order("updated_at", { ascending: false }),
    supabase.from("teacher_materials").select("id, title, file_name, size_bytes").order("created_at", { ascending: false }),
    supabase.from("teacher_classroom_lesson_shares").select("lesson_id").eq("classroom_id", id),
    supabase.from("teacher_classroom_material_shares").select("material_id").eq("classroom_id", id),
  ]);
  const classroom = ((overview.data ?? []) as ClassroomSummary[]).find((c) => c.classroom_id === id);
  if (overview.error || !classroom || rosters.error || requests.error) notFound();
  const sharedLessons = new Set((lessonShares.data ?? []).map((row) => row.lesson_id as string));
  const sharedMaterials = new Set((materialShares.data ?? []).map((row) => row.material_id as string));
  const query = await searchParams;
  const { ok, error } = noticeParts(readNotice(query.n));
  const notice = ok && Object.hasOwn(NOTICES, ok) ? ok : undefined;
  return <><LiveRefresh /><ForgetNotice /><TeacherClassroomDetailView
    classroom={classroom}
    members={(rosters.data ?? []).filter((row: { classroom_id: string }) => row.classroom_id === id)}
    requests={(requests.data ?? []).filter((row: { classroom_id: string }) => row.classroom_id === id)}
    lessons={(lessons.data ?? []).map((l) => ({ id: l.id, title: l.title, shared: sharedLessons.has(l.id) }))}
    materials={(materials.data ?? []).map((m) => ({ ...m, shared: sharedMaterials.has(m.id) }))}
    notice={notice ? NOTICES[notice] : undefined}
    error={classroomErrorMessage(error)} /></>;
}
