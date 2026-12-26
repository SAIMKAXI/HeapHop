// The teacher's Home: first the students waiting to join, then the lessons edited last, then the classrooms.
import { ArrowRight, PencilLine, Plus, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import type { ClassroomSummary, WaitingStudent } from "@/core/classrooms";
import type { TeacherLessonSummary } from "@/core/teacher-lessons";
import { LocalDate } from "@/ui/site/local-time";
import { card, iconTile, lift, panel, secondaryButton, smallButton, textLink } from "@/ui/styles";
import { DecideRequest } from "./classroom/decide-request";
import { Initials } from "./initials";

/** Home shows this many requests; the rest are in their classrooms. */
const MAX_WAITING = 8;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function TeacherHomeView({ fullName, recent, classrooms, shares, waiting }: {
  fullName: string; recent: TeacherLessonSummary[]; classrooms: ClassroomSummary[]; waiting: WaitingStudent[];
  /** Item id -> the classrooms it is shared with. */
  shares: Map<string, Set<string>>;
}) {
  const firstName = fullName.trim().split(/\s+/)[0] || "Teacher";
  const names = new Map(classrooms.map((c) => [c.classroom_id, c.name]));
  const active = classrooms.filter((c) => !c.archived_at);
  const sharedItems = (id: string) => [...shares.values()].filter((rooms) => rooms.has(id)).length;
  const more = waiting.length - MAX_WAITING;
  return <>
    <header className="mb-6">
      <h1 className="text-3xl font-bold tracking-tight">Welcome, {firstName}</h1>
      <p className="mt-2 text-sm text-muted-foreground" data-waiting-summary>
        {waiting.length ? `${plural(waiting.length, "student")} ${waiting.length === 1 ? "is" : "are"} waiting to join.` : "No one is waiting to join."}
      </p>
    </header>

    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className={card} data-home-waiting>
        <h2 className="flex items-center gap-3 text-lg font-bold"><span className={iconTile}><UserPlus size={20} aria-hidden /></span>Waiting to join</h2>
        {waiting.length ? <ul className="mt-2 divide-y divide-card-border">{waiting.slice(0, MAX_WAITING).map((r) =>
          <li key={r.classroom_id + r.student_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-join-request={r.student_id}>
            <div className="flex min-w-0 items-center gap-3">
              <Initials name={r.full_name} />
              <div className="min-w-0">
                <p className="font-semibold">{r.full_name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground"><a href={`/teacher/classroom/${r.classroom_id}`} className="hover:text-accent hover:underline">{names.get(r.classroom_id)}</a> · {r.university} · <LocalDate iso={r.requested_at} /></p>
              </div>
            </div>
            <DecideRequest classroomId={r.classroom_id} request={r} />
          </li>)}</ul>
          : <p className="mt-3 rounded-lg bg-background p-4 text-sm text-muted-foreground">When a student uses a join code, their request appears here for you to approve.</p>}
        {more > 0 && <p className="border-t border-card-border pt-3 text-sm text-muted-foreground" data-more-waiting>{plural(more, "more student")} waiting. Open a classroom below to approve several at once.</p>}
      </section>

      <section className={card} data-home-recent>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-3 text-lg font-bold"><span className={iconTile}><PencilLine size={20} aria-hidden /></span>Continue editing</h2>
          {recent.length > 0 && <a href="/teacher/lessons" className={`${textLink} text-sm`}>All lessons</a>}
        </div>
        {recent.length ? <ul className="mt-2 divide-y divide-card-border">{recent.map((lesson) =>
          <li key={lesson.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{lesson.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{shares.get(lesson.id)?.size ? "Shared" : "Private"} · Edited <LocalDate iso={lesson.updated_at} /></p>
            </div>
            <a href={`/teacher/lessons/${lesson.id}/edit`} className={`${smallButton} shrink-0`} aria-label={`Edit ${lesson.title}`}>Edit</a>
          </li>)}</ul>
          : <div className="mt-3 rounded-lg bg-background p-4 text-sm text-muted-foreground" data-no-lessons>
            <p>No lessons yet. Write a C++ program and add checkpoints that explain it step by step.</p>
            <a href="/teacher/lessons/new" className={`${secondaryButton} mt-3 gap-2 text-foreground`}><Plus size={16} aria-hidden /> Create your first lesson</a>
          </div>}
      </section>
    </div>

    <section className="mt-8" data-home-classrooms>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Classrooms</h2>
        <Link href="/teacher/classroom" className={`${textLink} text-sm`}>All classrooms</Link>
      </div>
      {active.length ? <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{active.map((c) => {
        const items = sharedItems(c.classroom_id);
        const pending = Number(c.pending_count ?? 0);
        return <a key={c.classroom_id} href={`/teacher/classroom/${c.classroom_id}`} className={`${panel} ${lift} flex items-center gap-3 p-4`} data-home-classroom={c.classroom_id}>
          <span className={iconTile}><Users size={20} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{c.name}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{plural(c.member_count, "student")} · {items ? `${plural(items, "item")} shared` : "Nothing shared yet"}</span>
            {pending > 0 && <span className="mt-1 block text-xs font-semibold text-accent">{pending} waiting to join</span>}
          </span>
          <ArrowRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
        </a>;
      })}</div>
        : <p className="mt-3 text-sm text-muted-foreground">You have no active classrooms. <Link href="/teacher/classroom#new" className={textLink}>Create one</Link> to share lessons and files.</p>}
    </section>
  </>;
}
