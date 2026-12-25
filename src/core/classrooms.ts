// Classroom rules shared by the classroom pages, server actions and tests.
// The database enforces the same limits; these keep forms and messages consistent.
import { formatDateTime } from "./local-time";

/** A teacher may have at most this many classrooms in total, archived ones included. */
export const MAX_CLASSROOMS = 5;
/** A classroom holds at most this many students. */
export const MAX_CLASSROOM_STUDENTS = 70;
/** A student can be in at most this many classrooms that are not archived. */
export const MAX_STUDENT_CLASSROOMS = 3;
/** A student can send at most this many join requests to one classroom. */
export const MAX_JOIN_REQUESTS = 10;
/** After a rejection, a student waits this long before asking the same classroom again. */
export const REJECTION_WAIT_HOURS = 10;

/** Join-code lifetimes a teacher can choose. `null` means the code does not expire. */
export const EXPIRY_OPTIONS: { days: number | null; label: string }[] = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
  { days: 30, label: "30 days" },
  { days: null, label: "Never expires" },
];

/**
 * Reads the expiry chosen in a form: 1, 7, 14 or 30 days, or "never" (returned as null).
 * Anything else returns undefined, which callers treat as invalid input.
 */
export function parseExpiryDays(value: unknown): number | null | undefined {
  if (value === "never" || value === "0") return null;
  if (typeof value !== "string" || !/^\d{1,2}$/.test(value)) return undefined;
  const days = Number(value);
  return EXPIRY_OPTIONS.some((option) => option.days === days) ? days : undefined;
}

/** Human description of when a join code stops working. The time is in `timeZone`, or the machine's own. */
export function describeExpiry(expiresAt: string | null, now: Date = new Date(), timeZone?: string): string {
  if (!expiresAt) return "Never expires";
  const at = new Date(expiresAt);
  if (Number.isNaN(at.getTime())) return "Never expires";
  if (at.getTime() <= now.getTime()) return "Expired: change the code to let students request to join";
  return `Expires ${formatDateTime(expiresAt, timeZone)}`;
}

export function isCodeExpired(expiresAt: string | null, now: Date = new Date()): boolean {
  return Boolean(expiresAt) && new Date(expiresAt as string).getTime() <= now.getTime();
}

/** Explains a ?error= value set by the classroom actions. */
export function classroomErrorMessage(code: string | undefined): string | undefined {
  if (!code) return undefined;
  if (code === "limit") return `You already have ${MAX_CLASSROOMS} classrooms (archived ones count too). Delete one you no longer need to make room.`;
  if (code === "classfull") return `This classroom already has ${MAX_CLASSROOM_STUDENTS} students, the most it can hold.`;
  if (code === "studentlimit") return `That student is already in ${MAX_STUDENT_CLASSROOMS} classrooms. They can join this one after leaving another, or when one is archived.`;
  if (code === "confirm") return "Type the classroom's exact name to delete it.";
  if (code === "input") return "Check the classroom name (2 to 80 characters) and the code expiry, then try again.";
  if (code === "archived") return "This classroom is archived, so it is read-only. Restore it first.";
  if (code === "missing") return "That classroom, request or item no longer exists.";
  if (code === "rate") return "Too many classroom changes. Try again later.";
  return "That classroom change could not be completed.";
}

// ---- rows the classroom pages show ----

/** A classroom in its teacher's list. */
export type ClassroomSummary = {
  classroom_id: string; name: string; join_code: string; join_code_expires_at: string | null;
  archived_at: string | null; created_at: string; member_count: number; pending_count: number;
};
export type ClassroomMember = { student_id: string; full_name: string; university: string; joined_at: string };
export type ClassroomRequest = { student_id: string; full_name: string; university: string; requested_at: string };

/** What a student sees. */
export type StudentClassroom = { id: string; name: string; teacherName: string; teacherUniversity: string; archived: boolean };
export type StudentLesson = { classroomId: string; id: string; title: string; summary: string };
export type StudentMaterial = { classroomId: string; id: string; title: string; description: string; fileName: string; sizeBytes: number };
export type PendingRequest = { classroom_id: string; classroom_name: string; teacher_name: string; teacher_university: string; requested_at: string };
/** A request the teacher turned down. `retry_after` is set while the student must still wait. */
export type RejectedRequest = {
  classroom_id: string; classroom_name: string; teacher_name: string; teacher_university: string;
  rejected_at: string; requests_left: number; retry_after: string | null;
};
