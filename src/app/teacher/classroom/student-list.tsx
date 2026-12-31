"use client";
// The enrolled students, with a search once the list is long, and removing one.
import { Search, UserMinus } from "lucide-react";
import { useState } from "react";
import { InPlaceForm } from "@/app/_parts/in-place";
import type { ClassroomMember } from "@/core/classrooms";
import { finishedCounts, type LessonProgress } from "@/core/lesson-progress";
import { removeClassroomMember } from "@/server/actions/teacher-classroom";
import { LocalDate } from "@/ui/site/local-time";
import { Popover } from "@/ui/site/popover";
import { SubmitButton } from "@/ui/site/submit-button";
import { card, confirmDangerButton, field, floatingBox, iconButton } from "@/ui/styles";
import { Initials } from "@/ui/site/initials";

/** Shorter lists are quicker to read than to search. */
const SEARCH_FROM = 8;

export function StudentList({ classroomId, classroomName, members, progress, sharedLessons }: {
  classroomId: string; classroomName: string; members: ClassroomMember[];
  /** Null when it could not be read: the list then says nothing about it. */
  progress: LessonProgress[] | null; sharedLessons: number;
}) {
  const [query, setQuery] = useState("");
  const finished = finishedCounts(progress ?? []);
  const wanted = query.trim().toLowerCase();
  const found = members.filter((m) => `${m.full_name} ${m.university}`.toLowerCase().includes(wanted));
  return <section className={`${card} mt-4`} data-classroom-members>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-bold">Enrolled students <span className="font-normal text-muted-foreground">({members.length})</span></h2>
      {members.length >= SEARCH_FROM && <div className="relative w-full sm:w-64">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={`${field} pl-9`} placeholder="Find a student" aria-label="Find a student" data-student-search />
      </div>}
    </div>
    {found.length ? <ul className="mt-3 divide-y divide-card-border">{found.map((m) =>
      <li key={m.student_id} className="flex items-center justify-between gap-3 py-2.5" data-classroom-member={m.student_id}>
        <div className="flex min-w-0 items-center gap-3"><Initials name={m.full_name} />
          <div className="min-w-0"><p className="font-semibold">{m.full_name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{m.university} · Joined <LocalDate iso={m.joined_at} /></p>
            {progress && sharedLessons > 0 && <p className="mt-0.5 text-xs text-muted-foreground" data-finished-count>Finished {finished.get(m.student_id) ?? 0} of {sharedLessons} lesson{sharedLessons === 1 ? "" : "s"}</p>}</div></div>
        <Popover className="relative">
          <summary className={`${iconButton} cursor-pointer list-none`} aria-label={`Remove ${m.full_name}`} title="Remove student"><UserMinus size={16} aria-hidden /></summary>
          <InPlaceForm action={removeClassroomMember} className={`${floatingBox} right-0 mt-2 w-64 border-danger/40 p-3`}>
            <input type="hidden" name="classroomId" value={classroomId} /><input type="hidden" name="studentId" value={m.student_id} />
            <p className="text-xs leading-5 text-muted-foreground">Remove {m.full_name} from {classroomName}? They immediately lose access to what you shared with this classroom.</p>
            <SubmitButton className={`${confirmDangerButton} mt-3`}>Remove student</SubmitButton>
          </InPlaceForm>
        </Popover>
      </li>)}</ul>
      : <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground">{members.length ? "No student matches." : "No students enrolled yet."}</p>}
  </section>;
}
