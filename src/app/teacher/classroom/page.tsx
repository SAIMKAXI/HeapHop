import { LiveRefresh } from "@/app/_parts/live-refresh";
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
  const query = await searchParams;
  return <><LiveRefresh /><TeacherClassroomListView classrooms={(data ?? []) as ClassroomSummary[]}
    notice={query.deleted === "1" ? "Classroom deleted. Your lessons and files are still in your workspace." : undefined}
    error={classroomErrorMessage(typeof query.error === "string" ? query.error : undefined)} /></>;
}
