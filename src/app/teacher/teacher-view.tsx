import { BookOpen, LockKeyhole, Sparkles } from "lucide-react";
import { AppHeader } from "@/ui/site/app-header";

const card = "rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6";

export function TeacherView({ fullName, workspaceCreatedAt }: { fullName: string; workspaceCreatedAt: string }) {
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

        <section className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className={card} data-my-lessons>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <BookOpen size={21} aria-hidden />
              </span>
              <div>
                <h2 className="text-lg font-bold">My Lessons</h2>
                <p className="text-sm text-muted-foreground">Your own teaching content</p>
              </div>
            </div>
            <div className="mt-6 rounded-xl border border-dashed border-card-border px-4 py-8 text-center">
              <p className="font-semibold">Your lesson space is ready</p>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                Lessons you create will appear here. They stay separate from HeapHop&apos;s official Learn library and are private to your teacher account.
              </p>
              <p className="mt-4 text-xs text-muted-foreground">Lesson creation and uploads are part of the next CMS modules.</p>
            </div>
          </div>

          <aside className={card} data-workspace-privacy>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <LockKeyhole size={21} aria-hidden />
              </span>
              <h2 className="text-lg font-bold">Private workspace</h2>
            </div>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Students and other teachers cannot browse this workspace. Access is checked by the server and restricted again by database Row Level Security.
            </p>
            <p className="mt-5 border-t border-card-border pt-4 text-xs text-muted-foreground">
              Workspace created <span className="font-medium text-foreground">{createdLabel}</span>
            </p>
          </aside>
        </section>

        <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground" data-teacher-next-stage>
          <Sparkles size={14} aria-hidden />
          Your private workspace is the foundation for the lesson builder and uploads in later modules.
        </div>
      </main>
    </div>
  );
}
