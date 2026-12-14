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
import { classroomErrorMessage } from "@/core/classrooms";
import { TeacherClassroomListView, type ClassroomSummary } from "./teacher-classroom-view";

export const dynamic = "force-dynamic";

export default async function TeacherClassroomsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") notFound();
  const { data, error } = await (await serverSupabase()).rpc("teacher_classrooms_overview");
  if (error) notFound();
  const notice = noticeParts(readNotice((await searchParams).n));
  return <><LiveRefresh /><ForgetNotice /><TeacherClassroomListView classrooms={(data ?? []) as ClassroomSummary[]}
    notice={notice.ok === "deleted" ? "Classroom deleted. Your lessons and files are still in your workspace." : undefined}
    error={classroomErrorMessage(notice.error)} /></>;
}
