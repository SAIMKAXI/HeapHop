import { noticeParts, readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { LiveRefresh } from "@/app/_parts/live-refresh";
import { notFound } from "next/navigation";
import { cleanJoinCode, joinPath, MAX_CLASSROOM_STUDENTS, MAX_JOIN_REQUESTS, MAX_STUDENT_CLASSROOMS, REJECTION_WAIT_HOURS } from "@/core/classrooms";
import { requireViewer } from "@/server/session";
import { studentClassrooms } from "@/server/queries/classrooms";
import { StudentClassroomView } from "./student-classroom-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Classroom" };

const NOTICES: Record<string, { kind: "ok" | "error"; text: string }> = {
  requested: { kind: "ok", text: "Request sent. You'll see the classroom here once your teacher approves it." },
  already: { kind: "ok", text: "You're already enrolled in that classroom." },
  cancelled: { kind: "ok", text: "Join request cancelled." },
  left: { kind: "ok", text: "You have left the classroom." },
};
const ERRORS: Record<string, string> = {
  code: "That join code is invalid, has expired, or belongs to an archived classroom.",
  busy: "That classroom has too many pending requests. Ask your teacher to review them first.",
  full: `That classroom is full: it already has ${MAX_CLASSROOM_STUDENTS} students.`,
  three: `You're already in ${MAX_STUDENT_CLASSROOMS} classrooms, the most at one time. You can join another once one of them is archived or you leave one.`,
  attempts: `You've used all ${MAX_JOIN_REQUESTS} requests for that classroom. Ask your teacher in person.`,
  wait: `Your last request to that classroom was rejected. You can ask again ${REJECTION_WAIT_HOURS} hours after the rejection.`,
  rate: "Too many attempts. Try again later.",
  role: "Only student accounts can join classrooms.",
};

export default async function StudentClassroomPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  // From a join link. Someone who must log in first comes back with the code still filled in.
  const joinCode = cleanJoinCode(query.code);
  const viewer = await requireViewer(joinCode ? joinPath(joinCode) : "/classroom");
  if (viewer.role !== "student") notFound();
  const shown = await studentClassrooms();
  if (!shown) notFound();

  const { ok: noticeKey, error: errorKey } = noticeParts(readNotice(query.n));
  const notice = noticeKey && Object.hasOwn(NOTICES, noticeKey) ? NOTICES[noticeKey] : errorKey ? { kind: "error" as const, text: ERRORS[errorKey] ?? "That classroom action could not be completed." } : undefined;
  return <><LiveRefresh /><ForgetNotice /><StudentClassroomView {...shown} notice={notice} joinCode={joinCode} /></>;
}
