import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { teacherWorkspace } from "@/server/queries/workspace";
import { TeacherView } from "./teacher-view";

export const dynamic = "force-dynamic";

export default async function TeacherPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();

  const workspace = await teacherWorkspace(viewer.id);
  if (!workspace) notFound();

  const query = await searchParams;
  const { ok, error } = noticeParts(readNotice(query.n));
  const notice = ok === "created" ? "Private lesson draft created."
    : ok === "updated" ? "Lesson saved."
    : ok === "deleted" ? "Lesson deleted."
    : ok === "uploaded" ? "Material added to your private library."
    : ok === "updatedMaterial" ? "File details saved."
    : ok === "deletedMaterial" ? "Material deleted."
    : undefined;
  const problem = !error ? undefined
    : error === "deleteRate" ? "You can delete at most 10 files an hour, and that limit is reached. The file was not deleted. Try again later."
    : error === "deleteGone" ? "That file was already deleted."
    : error === "deleteFailed" ? "The file could not be deleted, so it is still in your library. Try again; if it keeps happening, tell the HeapHop team."
    : error === "rate" ? "Too many changes. Try again later."
    : "That workspace change could not be completed.";

  return <><LiveRefresh /><ForgetNotice /><TeacherView
    fullName={viewer.fullName}
    classrooms={workspace.classrooms}
    shares={workspace.shares}
    error={problem}
    lessons={workspace.lessons}
    materials={workspace.materials}
    notice={notice}
  /></>;
}
