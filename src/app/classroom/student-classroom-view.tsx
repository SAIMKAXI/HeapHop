import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { joinTeacherClassroom } from "@/server/actions/teacher-classroom";

type Classroom = { id: string; name: string; teacher_id: string };
type Lesson = { id: string; teacher_id: string; title: string; summary: string; topic: string; shared_at: string | null };
const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 font-mono text-sm uppercase tracking-widest outline-none focus:border-accent";
const button = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90";

export function StudentClassroomView({ classrooms, lessons, notice }: {
  classrooms: Classroom[]; lessons: Lesson[]; notice?: string;
}) {
  return <div className="flex min-h-dvh flex-col bg-background" data-student-classroom>
    <AppHeader />
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <header className="mb-7"><p className="text-sm font-semibold tracking-wide text-accent">YOUR CLASSROOMS</p>
        <h1 className="mt-2 text-3xl font-bold">Classroom</h1>
        <p className="mt-2 text-sm text-muted-foreground">Join a teacher&apos;s classroom with their invite code. Only lessons that teacher explicitly shares will appear here.</p></header>
      {notice && <Banner kind={notice.startsWith("You joined") ? "ok" : "error"}>{notice}</Banner>}
      <section className="rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6">
        <h2 className="font-bold">Join a classroom</h2>
        <form action={joinTeacherClassroom} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="classroom-join-code">Teacher invite code</label>
          <input id="classroom-join-code" className={field} name="joinCode" required minLength={10} maxLength={10} pattern="[A-Fa-f0-9]{10}" placeholder="10-character invite code" />
          <button className={button} type="submit">Join classroom</button>
        </form>
      </section>
      {classrooms.map((classroom) => {
        const own = lessons.filter((lesson) => lesson.teacher_id === classroom.teacher_id);
        return <section key={classroom.id} className="mt-5 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6" data-enrolled-classroom={classroom.id}>
          <h2 className="text-lg font-bold">{classroom.name}</h2><p className="mt-1 text-sm text-muted-foreground">{own.length} shared lesson{own.length === 1 ? "" : "s"}</p>
          {own.length ? <ul className="mt-4 divide-y divide-card-border">{own.map((lesson) => <li key={lesson.id} className="py-3">
            <a href={"/classroom/lessons/" + lesson.id} className="font-semibold text-accent hover:underline" data-shared-lesson={lesson.id}>{lesson.title}</a>
            {lesson.summary && <p className="mt-1 text-sm text-muted-foreground">{lesson.summary}</p>}</li>)}</ul>
            : <p className="mt-4 text-sm text-muted-foreground">Your teacher has not shared any lessons yet.</p>}
        </section>;
      })}
    </main>
  </div>;
}
