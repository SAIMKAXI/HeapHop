import { FileCode2, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { InPlaceNotices } from "@/app/_parts/in-place";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { noticeParts, readNotice } from "@/server/notice";
import { teacherLessonLibrary } from "@/server/queries/workspace";
import { requireViewer } from "@/server/session";
import { Banner } from "@/ui/auth/form-bits";
import { card, primaryButton, secondaryButton } from "@/ui/styles";
import { TeacherShell } from "@/ui/teacher/teacher-shell";
import { LessonLibrary } from "./lesson-library";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lessons" };

const DONE: Record<string, string> = { created: "Private lesson draft created.", updated: "Lesson saved.", deleted: "Lesson deleted." };

export default async function TeacherLessonsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer("/teacher/lessons");
  if (viewer.role !== "teacher") notFound();
  const library = await teacherLessonLibrary(viewer.id);
  if (!library) notFound();
  const { ok, error } = noticeParts(readNotice((await searchParams).n));

  return <TeacherShell current="lessons" data-teacher-lessons><LiveRefresh /><ForgetNotice /><InPlaceNotices>
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight">Lessons</h1>
      <a href="/teacher/lessons/new" className={`${primaryButton} gap-2`} data-new-lesson><Plus size={16} aria-hidden /> New lesson</a>
    </header>
    {ok && DONE[ok] && <Banner kind="ok">{DONE[ok]}</Banner>}
    {error && <Banner kind="error">{error === "rate" ? "Too many lesson changes. Try again later." : "That lesson change could not be completed."}</Banner>}
    <section className={card}>
      {library.lessons.length ? <LessonLibrary {...library} /> : <div className="px-4 py-8 text-center" data-no-lessons>
        <FileCode2 size={24} className="mx-auto text-muted-foreground" aria-hidden />
        <p className="mt-3 font-semibold">No lessons yet</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Write a C++ program and add checkpoints that explain it step by step. It stays private until you share it.</p>
        <a href="/teacher/lessons/new" className={`${secondaryButton} mt-4 gap-2`}><Plus size={16} aria-hidden /> Create your first lesson</a>
      </div>}
    </section>
  </InPlaceNotices></TeacherShell>;
}
