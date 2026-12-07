import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { rotateClassroomCode, shareTeacherLesson } from "@/server/actions/teacher-classroom";

type Lesson = { id: string; title: string; shared_at: string | null };
type Member = { student_id: string; joined_at: string };
const card = "rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6";
const button = "inline-flex min-h-10 items-center justify-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent";

export function TeacherClassroomView({ name, inviteCode, members, lessons, notice }: {
  name: string; inviteCode: string; members: Member[]; lessons: Lesson[]; notice?: string;
}) {
  return <div className="flex min-h-dvh flex-col bg-background" data-teacher-classroom>
    <AppHeader />
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <a href="/teacher" className="text-sm text-muted-foreground hover:text-accent">← Teacher workspace</a>
      <header className="mb-7 mt-5">
        <p className="text-sm font-semibold tracking-wide text-accent">CLASSROOM MANAGEMENT</p>
        <h1 className="mt-2 text-3xl font-bold">{name}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Students can join with your invite code. Your lessons stay private until you explicitly share them below.</p>
      </header>
      {notice && <Banner kind="ok">{notice}</Banner>}
      <section className="grid gap-4 md:grid-cols-2">
        <div className={card}>
          <h2 className="font-bold">Student invite code</h2>
          <p className="mt-2 text-sm text-muted-foreground">Give this code only to students you want in your classroom.</p>
          <p className="my-5 rounded-xl border border-card-border bg-background px-4 py-4 text-center font-mono text-2xl font-bold tracking-[0.25em]" data-classroom-code>{inviteCode}</p>
          <form action={rotateClassroomCode}><button className={button} type="submit">Rotate invite code</button></form>
          <p className="mt-3 text-xs text-muted-foreground">Rotating immediately invalidates the previous code. Existing students remain enrolled.</p>
        </div>
        <div className={card}>
          <h2 className="font-bold">Enrolled students</h2>
          <p className="mt-2 text-sm text-muted-foreground">{members.length} student{members.length === 1 ? "" : "s"} joined</p>
          {members.length ? <ul className="mt-4 divide-y divide-card-border">{members.map((m) =>
            <li key={m.student_id} className="py-3 text-sm"><span className="font-mono">{m.student_id.slice(0, 8)}…</span>
              <span className="ml-2 text-xs text-muted-foreground">Joined {new Date(m.joined_at).toLocaleDateString()}</span></li>)}</ul>
            : <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground">No students have joined yet.</p>}
        </div>
      </section>
      <section className={card + " mt-4"}>
        <h2 className="font-bold">Share lessons with this classroom</h2>
        <p className="mt-2 text-sm text-muted-foreground">Only enrolled students can see shared lessons. Unsharing removes student access immediately; your private draft remains in My Lessons.</p>
        {lessons.length ? <div className="mt-4 divide-y divide-card-border">{lessons.map((lesson) =>
          <article key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-share-lesson={lesson.id}>
            <div><h3 className="font-semibold">{lesson.title}</h3><p className="mt-1 text-xs text-muted-foreground">{lesson.shared_at ? "Shared with your classroom" : "Private draft"}</p><a href={"/teacher/lessons/" + lesson.id + "/preview"} className="mt-1 inline-block text-xs font-semibold text-accent hover:underline">Preview before sharing</a></div>
            <form action={shareTeacherLesson}><input type="hidden" name="lessonId" value={lesson.id} />
              <input type="hidden" name="shared" value={lesson.shared_at ? "0" : "1"} />
              <button type="submit" className={button} data-toggle-sharing>{lesson.shared_at ? "Stop sharing" : "Share with class"}</button></form>
          </article>)}</div> : <p className="mt-4 text-sm text-muted-foreground">Create a lesson draft first, then you can share it here.</p>}
      </section>
    </main>
  </div>;
}
