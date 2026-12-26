import { notFound } from "next/navigation";
import { InPlaceNotices } from "@/app/_parts/in-place";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { teacherHome } from "@/server/queries/workspace";
import { requireViewer } from "@/server/session";
import { TeacherShell } from "@/ui/teacher/teacher-shell";
import { TeacherHomeView } from "./home-view";

export const dynamic = "force-dynamic";

export default async function TeacherPage() {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();
  const home = await teacherHome(viewer.id);
  if (!home) notFound();
  return <TeacherShell current="home" data-teacher-workspace><LiveRefresh />
    <InPlaceNotices><TeacherHomeView fullName={viewer.fullName} {...home} /></InPlaceNotices>
  </TeacherShell>;
}
