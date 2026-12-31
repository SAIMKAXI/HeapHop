import { notFound } from "next/navigation";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { classroomErrorMessage } from "@/core/classrooms";
import { noticeParts, readNotice } from "@/server/notice";
import { teacherClassrooms } from "@/server/queries/classrooms";
import { requireViewer } from "@/server/session";
import { NewClassroomView } from "../teacher-classroom-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "New classroom" };

export default async function NewClassroomPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher/classroom/new");
  if (viewer.role !== "teacher") notFound();
  const classrooms = await teacherClassrooms();
  if (!classrooms) notFound();
  const notice = noticeParts(readNotice((await searchParams).n));
  return <><ForgetNotice /><NewClassroomView used={classrooms.length} error={classroomErrorMessage(notice.error)} /></>;
}
