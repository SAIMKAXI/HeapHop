import { Upload } from "lucide-react";
import { notFound } from "next/navigation";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { InPlaceNotices } from "@/app/_parts/in-place";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { formatBytes, TEACHER_STORAGE_QUOTA_BYTES } from "@/core/teacher-materials";
import { noticeParts, readNotice } from "@/server/notice";
import { teacherFileLibrary } from "@/server/queries/workspace";
import { requireViewer } from "@/server/session";
import { Banner } from "@/ui/auth/form-bits";
import { card, primaryButton } from "@/ui/styles";
import { TeacherShell } from "@/ui/teacher/teacher-shell";
import { FileLibrary } from "./file-library";

export const dynamic = "force-dynamic";
export const metadata = { title: "Files" };

const DONE: Record<string, string> = {
  uploaded: "Material added to your private library.", updatedMaterial: "File details saved.", deletedMaterial: "Material deleted.",
};
const PROBLEMS: Record<string, string> = {
  deleteRate: "You can delete at most 10 files an hour, and that limit is reached. The file was not deleted. Try again later.",
  deleteGone: "That file was already deleted.",
  deleteFailed: "The file could not be deleted, so it is still in your library. Try again; if it keeps happening, tell the HeapHop team.",
};

export default async function TeacherFilesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer("/teacher/materials");
  if (viewer.role !== "teacher") notFound();
  const library = await teacherFileLibrary(viewer.id);
  if (!library) notFound();
  const { ok, error } = noticeParts(readNotice((await searchParams).n));
  const used = library.files.reduce((sum, file) => sum + file.size_bytes, 0);

  return <TeacherShell current="files" data-teacher-files><LiveRefresh /><ForgetNotice /><InPlaceNotices>
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Files</h1>
        <p className="mt-1 text-sm text-muted-foreground" data-storage-total>{formatBytes(used)} of {formatBytes(TEACHER_STORAGE_QUOTA_BYTES)} used</p>
      </div>
      <a href="/teacher/materials/new" className={`${primaryButton} gap-2`} data-upload-material><Upload size={16} aria-hidden /> Upload file</a>
    </header>
    {ok && DONE[ok] && <Banner kind="ok">{DONE[ok]}</Banner>}
    {error && <Banner kind="error">{PROBLEMS[error] ?? "That file change could not be completed."}</Banner>}
    <section className={card}>
      {library.files.length ? <FileLibrary {...library} />
        : <p className="px-4 py-8 text-center text-sm text-muted-foreground">No files yet. Upload PDFs, Word documents or C++ files (up to 10 MiB each). They stay private until you share them.</p>}
    </section>
  </InPlaceNotices></TeacherShell>;
}
