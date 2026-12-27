// Under a shared lesson: how far the class is, and who is where when opened.
import type { ClassroomMember } from "@/core/classrooms";
import { lessonStandings, type LessonProgress, type ProgressState } from "@/core/lesson-progress";

const GROUPS: { state: ProgressState; title: string }[] = [
  { state: "unopened", title: "Not opened" },
  { state: "opened", title: "Opened, not finished" },
  { state: "finished", title: "Finished" },
];

export function LessonStandings({ lessonId, members, progress }: { lessonId: string; members: ClassroomMember[]; progress: LessonProgress[] }) {
  if (!members.length) return null;
  const standings = lessonStandings(lessonId, members, progress);
  const share = (n: number) => `${(n / members.length) * 100}%`;
  return <details className="group mt-3" data-lesson-standings={lessonId}>
    <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent lg:min-h-8">
      <span className="flex h-2 w-28 shrink-0 overflow-hidden rounded-full bg-card-border" aria-hidden>
        <span className="bg-accent" style={{ width: share(standings.finished.length) }} />
        <span className="bg-accent/35" style={{ width: share(standings.opened.length) }} />
      </span>
      <span><strong className="text-foreground">{standings.finished.length} of {members.length}</strong> finished · {standings.opened.length} opened · {standings.unopened.length} not opened</span>
      <span className="font-semibold text-accent"><span className="group-open:hidden">Show names</span><span className="hidden group-open:inline">Hide names</span></span>
    </summary>
    <div className="mt-2 grid gap-4 rounded-xl bg-background p-4 sm:grid-cols-3">
      {GROUPS.map(({ state, title }) => <div key={state} data-standing={state}>
        <h4 className="text-xs font-semibold">{title} <span className="font-normal text-muted-foreground">({standings[state].length})</span></h4>
        {standings[state].length ? <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">{standings[state].map((m) => <li key={m.student_id} className="break-words">{m.full_name}</li>)}</ul>
          : <p className="mt-1.5 text-sm text-muted-foreground">No one</p>}
      </div>)}
    </div>
  </details>;
}
