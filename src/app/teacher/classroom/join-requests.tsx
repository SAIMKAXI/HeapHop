"use client";
// The students waiting to join a classroom: decide one by one, or tick several and approve them together.
import { useState } from "react";
import { InPlaceForm } from "@/app/_parts/in-place";
import type { ClassroomRequest } from "@/core/classrooms";
import { approveJoinRequests } from "@/server/actions/teacher-classroom";
import { LocalDate } from "@/ui/site/local-time";
import { SubmitButton } from "@/ui/site/submit-button";
import { card, primaryButton } from "@/ui/styles";
import { Initials } from "@/ui/site/initials";
import { DecideRequest } from "./decide-request";

const tick = "size-5 shrink-0 accent-[var(--accent)]";

export function JoinRequests({ classroomId, requests }: { classroomId: string; requests: ClassroomRequest[] }) {
  // Only students the teacher ticked: one whose request arrives later is never approved unseen.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const chosen = requests.filter((r) => ticked.has(r.student_id));
  const all = requests.length > 0 && chosen.length === requests.length;
  const toggle = (id: string) => setTicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return <section id="requests" className={card} data-join-requests>
    <h2 className="font-bold">Join requests <span className="font-normal text-muted-foreground">({requests.length})</span></h2>
    {requests.length === 0 ? <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground">No requests waiting.</p> : <>
      <p className="mt-2 text-sm text-muted-foreground">Check each name against your class list. Approved students can open what you share with this classroom.</p>
      {requests.length > 1 && <div className="mt-4 flex min-h-14 flex-wrap items-center justify-between gap-3 rounded-xl bg-background px-3 py-2">
        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className={tick} checked={all} ref={(box) => { if (box) box.indeterminate = chosen.length > 0 && !all; }}
            onChange={() => setTicked(new Set(all ? [] : requests.map((r) => r.student_id)))} data-tick-all />
          Select all
        </label>
        {chosen.length > 0 && <InPlaceForm action={approveJoinRequests}>
          <input type="hidden" name="classroomId" value={classroomId} />
          {chosen.map((r) => <input key={r.student_id} type="hidden" name="studentId" value={r.student_id} />)}
          <SubmitButton className={primaryButton} pendingLabel="Approving…" data-approve-selected>Approve {chosen.length} selected</SubmitButton>
        </InPlaceForm>}
      </div>}
      <ul className="mt-2 divide-y divide-card-border">{requests.map((r) =>
        <li key={r.student_id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3" data-join-request={r.student_id}>
          <label className="flex min-w-0 cursor-pointer items-center gap-3">
            {requests.length > 1 && <input type="checkbox" className={tick} checked={ticked.has(r.student_id)} onChange={() => toggle(r.student_id)} aria-label={`Select ${r.full_name}`} data-tick-request />}
            <Initials name={r.full_name} />
            <span className="min-w-0"><span className="block font-semibold">{r.full_name}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{r.university} · Requested <LocalDate iso={r.requested_at} /></span></span>
          </label>
          <DecideRequest classroomId={classroomId} request={r} />
        </li>)}</ul>
    </>}
  </section>;
}
