import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { cancelJoinRequest, joinTeacherClassroom } from "@/server/actions/teacher-classroom";

export type StudentClassroom = { id: string; name: string; teacherName: string; teacherUniversity: string; archived: boolean };
export type StudentLesson = { classroomId: string; id: string; title: string; summary: string };
export type StudentMaterial = { classroomId: string; id: string; title: string; description: string; fileName: string; sizeBytes: number };
export type PendingRequest = { classroom_id: string; classroom_name: string; teacher_name: string; teacher_university: string; requested_at: string };

const card = "rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6";
const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 font-mono text-sm uppercase tracking-widest outline-none focus:border-accent";
const button = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90";
const small = "inline-flex min-h-9 items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent";

export function StudentClassroomView({ classrooms, pending, lessons, materials, notice }: {
  classrooms: StudentClassroom[]; pending: PendingRequest[]; lessons: StudentLesson[]; materials: StudentMaterial[];
  notice?: { kind: "ok" | "error"; text: string };
}) {
  return <div className="flex min-h-dvh flex-col bg-background" data-student-classroom>
    <AppHeader />
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <header className="mb-7"><p className="text-sm font-semibold tracking-wide text-accent">YOUR CLASSROOMS</p>
        <h1 className="mt-2 text-3xl font-bold">Classroom</h1>
        <p className="mt-2 text-sm text-muted-foreground">Enter a join code from your teacher to request a place. Your teacher approves each request, and only lessons and files they share with your classroom appear here.</p></header>
      {notice && <Banner kind={notice.kind}>{notice.text}</Banner>}

      <section className={card}>
        <h2 className="font-bold">Join a classroom</h2>
        <form action={joinTeacherClassroom} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="classroom-join-code">Teacher join code</label>
          <input id="classroom-join-code" className={field} name="joinCode" required minLength={10} maxLength={10} pattern="[A-Fa-f0-9]{10}" placeholder="10-character join code" />
          <button className={button} type="submit">Request to join</button>
        </form>
      </section>

      {pending.length > 0 && <section className={card + " mt-5"} data-pending-requests>
        <h2 className="font-bold">Waiting for approval</h2>
        <ul className="mt-3 divide-y divide-card-border">{pending.map((r) =>
          <li key={r.classroom_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-pending-request={r.classroom_id}>
            <div><p className="font-semibold">{r.classroom_name}</p>
              <p className="text-xs text-muted-foreground">{r.teacher_name} · {r.teacher_university} · Requested {new Date(r.requested_at).toLocaleDateString("en-GB", { dateStyle: "medium" })}</p></div>
            <form action={cancelJoinRequest}><input type="hidden" name="classroomId" value={r.classroom_id} />
              <button type="submit" className={small} data-cancel-request>Cancel request</button></form>
          </li>)}</ul>
      </section>}

      {classrooms.map((classroom) => {
        const own = lessons.filter((lesson) => lesson.classroomId === classroom.id);
        const ownMaterials = materials.filter((material) => material.classroomId === classroom.id);
        return <section key={classroom.id} className="mt-5 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6" data-enrolled-classroom={classroom.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-lg font-bold">{classroom.name}</h2>
            {classroom.archived && <span className="rounded-full border border-card-border px-2 py-0.5 text-xs text-muted-foreground" data-archived-badge>Archived · read-only</span>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{classroom.teacherName} · {classroom.teacherUniversity} · {own.length} shared lesson{own.length === 1 ? "" : "s"}</p>
          {own.length ? <ul className="mt-4 divide-y divide-card-border">{own.map((lesson) => <li key={lesson.id} className="py-3">
            <a href={"/classroom/lessons/" + lesson.id} className="font-semibold text-accent hover:underline" data-shared-lesson={lesson.id}>{lesson.title}</a>
            {lesson.summary && <p className="mt-1 text-sm text-muted-foreground">{lesson.summary}</p>}</li>)}</ul>
            : <p className="mt-4 text-sm text-muted-foreground">Your teacher has not shared any lessons with this classroom yet.</p>}
          <div className="mt-5 border-t border-card-border pt-4" data-shared-material-list>
            <h3 className="font-semibold">Shared files ({ownMaterials.length})</h3>
            {ownMaterials.length ? <ul className="mt-2 divide-y divide-card-border">{ownMaterials.map((material) => <li key={material.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div><p className="text-sm font-medium">{material.title}</p><p className="text-xs text-muted-foreground">{material.fileName} · {Math.max(1, Math.ceil(material.sizeBytes / 1024))} KB</p>
                {material.description && <p className="mt-1 text-xs text-muted-foreground">{material.description}</p>}</div>
              <a href={"/materials/" + material.id + "/preview"} target="_blank" rel="noopener noreferrer" className={small} data-open-material-preview>Open file</a>
            </li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No files have been shared with this classroom yet.</p>}
          </div>
        </section>;
      })}
    </main>
  </div>;
}
