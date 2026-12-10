import Link from "next/link";
import { BookOpen, FileCode2, LockKeyhole, Plus, Sparkles, FileText } from "lucide-react";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { TEACHER_LESSON_TOPICS, type TeacherLessonRecord } from "@/core/teacher-lessons";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";
import { deleteTeacherLesson } from "@/server/actions/teacher-lessons";
import { deleteTeacherMaterial } from "@/server/actions/teacher-materials";

const card = "rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6";
const topicLabels = new Map(TEACHER_LESSON_TOPICS.map((topic) => [topic.value, topic.label]));

export function TeacherView({
  fullName, workspaceCreatedAt, lessons, materials, notice,
}: {
  fullName: string;
  workspaceCreatedAt: string;
  lessons: TeacherLessonRecord[];
  materials: TeacherMaterialRecord[];
  notice?: string;
}) {
  const firstName = fullName.trim().split(/\s+/)[0] || "Teacher";
  const created = new Date(workspaceCreatedAt);
  const createdLabel = Number.isNaN(created.getTime()) ? "Recently created" : created.toLocaleDateString();

  return (
    <div className="flex min-h-dvh flex-col bg-background" data-teacher-workspace>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:py-12">
        <header className="mb-8">
          <p className="text-sm font-semibold tracking-wide text-accent">PRIVATE TEACHER AREA</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Teacher workspace</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">Welcome, {firstName}. This is your private space for lessons and teaching materials.</p>
        </header>

        {notice && <Banner kind="ok">{notice}</Banner>}

        <div className="mb-5 flex flex-wrap gap-2">
          <Link href="/teacher/classroom" className="inline-flex min-h-10 items-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent" data-manage-classroom>Manage classrooms and sharing →</Link>
          <a href="/teacher/materials/new" className="inline-flex min-h-10 items-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90" data-upload-material>Upload material</a>
        </div>

        <section className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className={card} data-my-lessons>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <BookOpen size={21} aria-hidden />
                </span>
                <div>
                  <h2 className="text-lg font-bold">My Lessons</h2>
                  <p className="text-sm text-muted-foreground">Your own private teaching content</p>
                </div>
              </div>
              <a href="/teacher/lessons/new" data-new-lesson className="inline-flex min-h-10 items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90">
                <Plus size={16} aria-hidden /> New lesson
              </a>
            </div>

            {lessons.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-card-border px-4 py-8 text-center">
                <FileCode2 size={24} className="mx-auto text-muted-foreground" aria-hidden />
                <p className="mt-3 font-semibold">No lesson drafts yet</p>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  Start a private draft. It will be visible only to your teacher account and will not appear in HeapHop&apos;s official Learn library.
                </p>
                <a href="/teacher/lessons/new" className="mt-4 inline-flex min-h-10 items-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent" data-empty-create>
                  Create your first lesson
                </a>
              </div>
            ) : (
              <div className="mt-5 divide-y divide-card-border" data-teacher-lesson-list>
                {lessons.map((lesson) => (
                  <article key={lesson.id} data-teacher-lesson={lesson.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">{lesson.title}</h3>
                          <span className="rounded-full border border-card-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{lesson.shared_at ? "Shared with a classroom" : "Private draft"}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{topicLabels.get(lesson.topic) ?? lesson.topic} · Updated {new Date(lesson.updated_at).toLocaleDateString()}</p>
                        {lesson.summary && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{lesson.summary}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <a href={`/teacher/lessons/${lesson.id}/edit`} data-edit-lesson className="inline-flex min-h-9 items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent">
                          Edit draft
                        </a>
                        <details className="relative" data-delete-lesson={lesson.id}>
                          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold text-danger hover:border-danger">Delete</summary>
                          <form action={deleteTeacherLesson} className="absolute right-0 z-10 mt-2 w-64 rounded-xl border-2 border-danger/40 bg-card p-3 shadow-xl">
                            <input type="hidden" name="lessonId" value={lesson.id} />
                            <p className="text-xs leading-5 text-muted-foreground">Permanently delete this private draft? This cannot be undone.</p>
                            <button type="submit" className="mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">Delete draft</button>
                          </form>
                        </details>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <aside className={card} data-workspace-privacy>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <LockKeyhole size={21} aria-hidden />
              </span>
              <h2 className="text-lg font-bold">Private workspace</h2>
            </div>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Students, admins and other teachers cannot browse your private drafts or files. You choose exactly which lessons and files become visible to students enrolled in the classrooms you choose.
            </p>
            <p className="mt-5 border-t border-card-border pt-4 text-xs text-muted-foreground">
              Workspace created <span className="font-medium text-foreground">{createdLabel}</span>
            </p>
          </aside>
        </section>

        <section className={card + " mt-4"} data-my-materials>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent"><FileText size={21} aria-hidden /></span>
              <div><h2 className="text-lg font-bold">My Materials</h2><p className="text-sm text-muted-foreground">Private files, handouts and source code</p></div>
            </div>
            <a href="/teacher/materials/new" className="inline-flex min-h-10 items-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent">Add a file</a>
          </div>
          {materials.length === 0 ? (
            <p className="mt-5 rounded-xl border border-dashed border-card-border px-4 py-7 text-center text-sm text-muted-foreground">No files uploaded yet. Your files remain private unless you share them with your classroom.</p>
          ) : (
            <div className="mt-4 divide-y divide-card-border">
              {materials.map((material) => (
                <article key={material.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-teacher-material={material.id}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{material.title}</h3>
                      <span className="rounded-full border border-card-border px-2 py-0.5 text-[11px] text-muted-foreground">{material.shared_at ? "Shared with a classroom" : "Private"}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{material.file_name} · {Math.max(1, Math.ceil(material.size_bytes / 1024))} KB</p>
                    {material.description && <p className="mt-1 text-sm text-muted-foreground">{material.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <a href={"/materials/" + material.id + "/preview"} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent" data-open-material-preview>Open file</a>
                    <form action={deleteTeacherMaterial}>
                      <input type="hidden" name="materialId" value={material.id} />
                      <button type="submit" className="inline-flex min-h-9 items-center rounded-full border border-danger/50 px-3 py-1.5 text-xs font-semibold text-danger hover:border-danger" data-delete-material>Delete</button>
                    </form>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground" data-teacher-next-stage>
          <Sparkles size={14} aria-hidden />
          Lessons are private by default. Sharing is always an explicit teacher action, one classroom at a time.
        </div>
      </main>
    </div>
  );
}
