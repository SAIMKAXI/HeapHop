import { Check } from "lucide-react";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { LocalDate, LocalDateTime } from "@/ui/site/local-time";
import { SubmitButton } from "@/ui/site/submit-button";
import { MAX_JOIN_REQUESTS, type PendingRequest, type RejectedRequest, type StudentClassroom, type StudentLesson, type StudentMaterial } from "@/core/classrooms";
import { cancelJoinRequest, joinTeacherClassroom, leaveClassroom } from "@/server/actions/teacher-classroom";
import { card, confirmDangerButton, dangerButton, field, primaryButton, smallButton } from "@/ui/styles";

const codeField = `${field} font-mono uppercase tracking-widest`;

export function StudentClassroomView({ classrooms, pending, rejected, lessons, materials, notice, joinCode }: {
  classrooms: StudentClassroom[]; pending: PendingRequest[]; rejected: RejectedRequest[]; lessons: StudentLesson[]; materials: StudentMaterial[];
  notice?: { kind: "ok" | "error"; text: string };
  /** From a join link: already typed into the form, but sent only by the student. */
  joinCode?: string;
}) {
  return <div className="flex min-h-dvh flex-col bg-background" data-student-classroom>
    <AppHeader current="classroom" />
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <header className="mb-7"><p className="text-sm font-semibold tracking-wide text-accent">YOUR CLASSROOMS</p>
        <h1 className="mt-2 text-3xl font-bold">Classroom</h1>
        <p className="mt-2 text-sm text-muted-foreground">Enter a join code from your teacher to request a place. Your teacher approves each request, and only lessons and files they share with your classroom appear here.</p></header>
      {notice && <Banner kind={notice.kind}>{notice.text}</Banner>}

      <section className={card}>
        <h2 className="font-bold">Join a classroom</h2>
        {joinCode && <p className="mt-2 text-sm text-muted-foreground" data-join-link-hint>Your teacher&apos;s code is filled in. Press Request to join to ask for a place.</p>}
        <form action={joinTeacherClassroom} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="classroom-join-code">Teacher join code</label>
          {/* A pasted code often brings spaces along: they are accepted here and removed on the server. */}
          <input id="classroom-join-code" className={codeField} name="joinCode" required maxLength={60} pattern="\s*([A-Fa-f0-9]\s*){10}" title="The 10 letters and numbers your teacher gave you" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="10-character join code" defaultValue={joinCode} />
          <SubmitButton className={primaryButton} pendingLabel="Sending…">Request to join</SubmitButton>
        </form>
      </section>

      {pending.length > 0 && <section className={card + " mt-5"} data-pending-requests>
        <h2 className="font-bold">Waiting for approval</h2>
        <ul className="mt-3 divide-y divide-card-border">{pending.map((r) =>
          <li key={r.classroom_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-pending-request={r.classroom_id}>
            <div><p className="font-semibold">{r.classroom_name}</p>
              <p className="text-xs text-muted-foreground">{r.teacher_name} · {r.teacher_university} · Requested <LocalDate iso={r.requested_at} /></p></div>
            <form action={cancelJoinRequest}><input type="hidden" name="classroomId" value={r.classroom_id} />
              <SubmitButton className={smallButton} data-cancel-request>Cancel request</SubmitButton></form>
          </li>)}</ul>
      </section>}

      {rejected.length > 0 && <section className={card + " mt-5"} data-rejected-requests>
        <h2 className="font-bold">Not approved</h2>
        <p className="mt-2 text-sm text-muted-foreground">Your teacher turned down these requests. If you think it was a mistake, talk to them before asking again.</p>
        <ul className="mt-3 divide-y divide-card-border">{rejected.map((r) =>
          <li key={r.classroom_id} className="py-3" data-rejected-request={r.classroom_id}>
            <p className="font-semibold">{r.classroom_name}</p>
            <p className="text-xs text-muted-foreground">{r.teacher_name} · {r.teacher_university} · Turned down <LocalDate iso={r.rejected_at} /></p>
            <p className="mt-1 text-sm">{r.requests_left <= 0 ? `You've used all ${MAX_JOIN_REQUESTS} requests for this classroom.`
              : r.retry_after ? <>You can ask again after <LocalDateTime iso={r.retry_after} />.</>
              : "You can ask again now with the join code."}</p>
          </li>)}</ul>
      </section>}

      {classrooms.map((classroom) => {
        const own = lessons.filter((lesson) => lesson.classroomId === classroom.id);
        const ownMaterials = materials.filter((material) => material.classroomId === classroom.id);
        return <section key={classroom.id} className={`${card} mt-5`} data-enrolled-classroom={classroom.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-lg font-bold">{classroom.name}</h2>
            {classroom.archived && <span className="rounded-full border border-card-border px-2 py-0.5 text-xs text-muted-foreground" data-archived-badge>Archived · read-only</span>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{classroom.teacherName} · {classroom.teacherUniversity} · {own.length} shared lesson{own.length === 1 ? "" : "s"}</p>
          {own.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Your teacher can see which shared lessons you have opened and finished.</p>}
          {own.length ? <ul className="mt-4 divide-y divide-card-border">{own.map((lesson) => <li key={lesson.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><a href={"/classroom/lessons/" + lesson.id} className="font-semibold text-accent hover:underline" data-shared-lesson={lesson.id}>{lesson.title}</a>
              {lesson.progress !== "unopened" && <span className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent" data-own-progress={lesson.progress}>
                {lesson.progress === "finished" && <Check size={12} aria-hidden />}{lesson.progress === "finished" ? "Finished" : "Started"}</span>}</div>
            {lesson.summary && <p className="mt-1 text-sm text-muted-foreground">{lesson.summary}</p>}</li>)}</ul>
            : <p className="mt-4 text-sm text-muted-foreground">Your teacher has not shared any lessons with this classroom yet.</p>}
          <div className="mt-5 border-t border-card-border pt-4" data-shared-material-list>
            <h3 className="font-semibold">Shared files ({ownMaterials.length})</h3>
            {ownMaterials.length ? <ul className="mt-2 divide-y divide-card-border">{ownMaterials.map((material) => <li key={material.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div><p className="text-sm font-medium">{material.title}</p><p className="text-xs text-muted-foreground">{material.fileName} · {Math.max(1, Math.ceil(material.sizeBytes / 1024))} KB</p>
                {material.description && <p className="mt-1 text-xs text-muted-foreground">{material.description}</p>}</div>
              <a href={"/materials/" + material.id + "/preview"} target="_blank" rel="noopener noreferrer" className={smallButton} data-open-material-preview>Open file</a>
            </li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No files have been shared with this classroom yet.</p>}
          </div>
          <details className="mt-5 border-t border-card-border pt-4" data-leave-classroom={classroom.id}>
            <summary className={`${dangerButton} cursor-pointer list-none`}>Leave classroom…</summary>
            <form action={leaveClassroom} className="mt-3 max-w-md rounded-xl border-2 border-danger/40 bg-background/40 p-3">
              <input type="hidden" name="classroomId" value={classroom.id} />
              <p className="text-xs leading-5 text-muted-foreground">
                Leave <span className="font-semibold text-foreground">{classroom.name}</span>? You immediately lose access to everything shared here. {classroom.archived
                  ? "It is archived, so you can't join it again."
                  : "To come back, you need the join code and your teacher's approval again."}
              </p>
              <SubmitButton className={`${confirmDangerButton} mt-3`} data-confirm-leave>Leave classroom</SubmitButton>
            </form>
          </details>
        </section>;
      })}
    </main>
  </div>;
}
