import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { teacherClassrooms } from "@/server/queries/classrooms";
import { classroomErrorMessage } from "@/core/classrooms";
import { TeacherClassroomListView } from "./teacher-classroom-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Classrooms" };

export default async function TeacherClassroomsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") notFound();
  const classrooms = await teacherClassrooms();
  if (!classrooms) notFound();
  const notice = noticeParts(readNotice((await searchParams).n));
  return <><LiveRefresh /><ForgetNotice /><TeacherClassroomListView classrooms={classrooms}
    notice={notice.ok === "deleted" ? "Classroom deleted. Your lessons and files are still in your workspace." : undefined}
    error={classroomErrorMessage(notice.error)} /></>;
}
