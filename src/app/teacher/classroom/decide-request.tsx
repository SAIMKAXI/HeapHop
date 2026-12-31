// Approve or reject one student who asked to join.
import { InPlaceForm } from "@/app/_parts/in-place";
import type { ClassroomRequest } from "@/core/classrooms";
import { decideJoinRequest } from "@/server/actions/teacher-classroom";
import { SubmitButton } from "@/ui/site/submit-button";
import { primaryButton, secondaryButton } from "@/ui/styles";

const CHOICES = [
  { approve: "1", label: "Approve", look: primaryButton, mark: { "data-approve-request": "" } },
  { approve: "0", label: "Reject", look: secondaryButton, mark: { "data-reject-request": "" } },
];

export function DecideRequest({ classroomId, request }: { classroomId: string; request: ClassroomRequest }) {
  return <div className="flex gap-2">{CHOICES.map(({ approve, label, look, mark }) => (
    <InPlaceForm key={approve} action={decideJoinRequest}>
      <input type="hidden" name="classroomId" value={classroomId} />
      <input type="hidden" name="studentId" value={request.student_id} />
      <input type="hidden" name="approve" value={approve} />
      <SubmitButton className={look} aria-label={`${label} ${request.full_name}`} {...mark}>{label}</SubmitButton>
    </InPlaceForm>
  ))}</div>;
}
