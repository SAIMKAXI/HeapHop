import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { teacherClassroom } from "@/server/queries/classrooms";
import { isUuid } from "@/server/validate";
import { TeacherClassroomDetailView } from "../teacher-classroom-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Classroom" };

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
  const { ok } = noticeParts(readNotice((await searchParams).n));
  return <><LiveRefresh /><ForgetNotice /><TeacherClassroomDetailView
    {...detail}
    notice={ok === "created" ? "Classroom created. Share its join code with your students." : undefined} /></>;
}
