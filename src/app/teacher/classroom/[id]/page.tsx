import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { teacherClassroom } from "@/server/queries/classrooms";
import { isUuid } from "@/server/validate";
import { classroomErrorMessage } from "@/core/classrooms";
import { TeacherClassroomDetailView } from "../teacher-classroom-view";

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
  const detail = await teacherClassroom(id);
  if (!detail) notFound();
  const query = await searchParams;
  const { ok, error } = noticeParts(readNotice(query.n));
  const notice = ok && Object.hasOwn(NOTICES, ok) ? ok : undefined;
  return <><LiveRefresh /><ForgetNotice /><TeacherClassroomDetailView
    {...detail}
    notice={notice ? NOTICES[notice] : undefined}
    error={classroomErrorMessage(error)} /></>;
}
