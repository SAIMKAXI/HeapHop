"use server";
import { withNotice } from "@/server/notice";
// Classroom actions for teachers (several classrooms, join requests, codes, archiving and
// per-classroom sharing) and students (request to join, cancel a request, leave).
// Every RPC re-checks the caller's role, ownership, archive state and two-factor session.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { allow } from "@/server/rate-limit";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";
import { bulkApprovalNotice, classroomErrorMessage, cleanJoinCode, parseExpiryDays, type ActionNotice } from "@/core/classrooms";

const isRedirect = (error: unknown) => (error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT");
/** More than any class, so a form can't ask for endless work. */
const MAX_BULK_APPROVALS = 200;
const classroomPath = (id: string) => `/teacher/classroom/${id}`;

function refreshClassroomPages(id?: string) {
  revalidatePath("/teacher");
  revalidatePath("/teacher/classroom");
  revalidatePath("/teacher/lessons");
  revalidatePath("/teacher/materials");
  if (id) revalidatePath(classroomPath(id));
  revalidatePath("/classroom");
  revalidatePath("/learn");
}

async function teacher(path: string) {
  const viewer = await requireViewer(path);
  if (viewer.role !== "teacher") redirect("/teacher");
  return viewer;
}

/** Maps a database error code to the ?error= value the classroom pages explain. */
function errorParam(code: string | undefined): string {
  if (code === "23514") return "limit";
  if (code === "HH010") return "classfull";
  if (code === "HH011") return "studentlimit";
  if (code === "22023") return "input";
  if (code === "55000") return "archived";
  if (code === "P0002") return "missing";
  return "failed";
}

// ---------------------------------------------------------------- students

export async function joinTeacherClassroom(form: FormData): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") redirect(withNotice("/classroom", "error:role"));
  const code = cleanJoinCode(form.get("joinCode"));
  if (!code) redirect(withNotice("/classroom", "error:code"));
  let outcome = "requested";
  try {
    if (!(await allow("studentJoinClassroom", viewer.id))) redirect(withNotice("/classroom", "error:rate"));
    const supabase = await serverSupabase();
    const { data: classroomId, error } = await supabase.rpc("join_teacher_classroom", { p_join_code: code });
    if (error) {
      console.warn("[classroom] join: " + (error.code ?? "error"));
      const reason = { "54000": "busy", HH010: "full", HH011: "three", HH012: "attempts", HH013: "wait" }[error.code ?? ""] ?? "code";
      redirect(withNotice("/classroom", "error:" + (reason)));
    }
    if (isUuid(classroomId)) {
      const { data: member } = await supabase.from("teacher_classroom_memberships")
        .select("classroom_id").eq("classroom_id", classroomId).eq("student_id", viewer.id).maybeSingle();
      if (member) outcome = "member";
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] join: " + (error as Error).name);
    redirect(withNotice("/classroom", "error:code"));
  }
  revalidatePath("/classroom");
  redirect(outcome === "member" ? withNotice("/classroom", "already") : withNotice("/classroom", "requested"));
}

export async function cancelJoinRequest(form: FormData): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") redirect(withNotice("/classroom", "error:role"));
  const classroomId = form.get("classroomId");
  if (!isUuid(classroomId)) redirect(withNotice("/classroom", "error:failed"));
  try {
    if (!(await allow("studentCancelJoinRequest", viewer.id))) redirect(withNotice("/classroom", "error:rate"));
    const { error } = await (await serverSupabase()).from("teacher_classroom_join_requests")
      .delete().eq("classroom_id", classroomId).eq("student_id", viewer.id);
    if (error) {
      console.warn("[classroom] cancel: " + (error.code ?? "error"));
      redirect(withNotice("/classroom", "error:failed"));
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] cancel: " + (error as Error).name);
    redirect(withNotice("/classroom", "error:failed"));
  }
  revalidatePath("/classroom");
  redirect(withNotice("/classroom", "cancelled"));
}

export async function leaveClassroom(form: FormData): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") redirect(withNotice("/classroom", "error:role"));
  const classroomId = form.get("classroomId");
  if (!isUuid(classroomId)) redirect(withNotice("/classroom", "error:failed"));
  try {
    // Shares the limit for cancelling requests: both take the student out of a classroom's lists.
    if (!(await allow("studentCancelJoinRequest", viewer.id))) redirect(withNotice("/classroom", "error:rate"));
    // RLS lets a student delete only their own membership.
    const { data, error } = await (await serverSupabase()).from("teacher_classroom_memberships")
      .delete().eq("classroom_id", classroomId).eq("student_id", viewer.id).select("classroom_id").maybeSingle();
    if (error || !data) {
      if (error) console.warn("[classroom] leave: " + (error.code ?? "error"));
      redirect(withNotice("/classroom", "error:failed"));
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] leave: " + (error as Error).name);
    redirect(withNotice("/classroom", "error:failed"));
  }
  refreshClassroomPages(classroomId);
  redirect(withNotice("/classroom", "left"));
}

// ---------------------------------------------------------------- teachers: classrooms

export async function createClassroom(form: FormData): Promise<void> {
  const viewer = await teacher("/teacher/classroom/new");
  const name = form.get("name");
  const days = parseExpiryDays(form.get("expiryDays"));
  if (typeof name !== "string" || days === undefined) redirect(withNotice("/teacher/classroom/new", "error:input"));
  let created: string | null = null;
  try {
    if (!(await allow("teacherCreateClassroom", viewer.id))) redirect(withNotice("/teacher/classroom/new", "error:rate"));
    const { data, error } = await (await serverSupabase()).rpc("create_teacher_classroom", { p_name: name, p_expiry_days: days });
    if (error || !isUuid(data)) {
      if (error) console.warn("[classroom] create: " + (error.code ?? "error"));
      redirect(withNotice("/teacher/classroom/new", "error:" + (errorParam(error?.code))));
    }
    created = data;
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] create: " + (error as Error).name);
    redirect(withNotice("/teacher/classroom/new", "error:failed"));
  }
  refreshClassroomPages();
  redirect(withNotice(classroomPath(created), "created"));
}

const refused = (code = "failed"): ActionNotice => ({ kind: "error", text: classroomErrorMessage(code) as string });

/** Runs one classroom RPC for the classroom in the form, refreshes the page and says how it went. */
async function classroomChange(
  form: FormData,
  rule: "teacherUpdateClassroom" | "teacherRotateClassroomCode" | "teacherDecideJoinRequest" | "teacherRemoveClassroomMember" | "teacherShareLesson" | "teacherShareMaterial",
  done: string,
  run: (classroomId: string) => Promise<{ error: { code?: string } | null } | null>,
): Promise<ActionNotice> {
  const viewer = await teacher("/teacher/classroom");
  const classroomId = form.get("classroomId");
  if (!isUuid(classroomId)) return refused();
  try {
    if (!(await allow(rule, viewer.id))) return refused("rate");
    // run() returns null when the submitted form values are invalid.
    const result = await run(classroomId);
    if (!result) return refused("input");
    if (result.error) {
      console.warn(`[classroom] ${rule}: ${result.error.code ?? "error"}`);
      refreshClassroomPages(classroomId); // the page was probably out of date
      return refused(errorParam(result.error.code));
    }
  } catch (error) {
    console.warn(`[classroom] ${rule}: ${(error as Error).name}`);
    return refused();
  }
  refreshClassroomPages(classroomId);
  return { kind: "ok", text: done };
}

export async function renameClassroom(form: FormData): Promise<ActionNotice> {
  const name = form.get("name");
  return classroomChange(form, "teacherUpdateClassroom", "Classroom renamed.", async (id) => typeof name === "string"
    ? (await serverSupabase()).rpc("rename_teacher_classroom", { p_classroom_id: id, p_name: name }) : null);
}

export async function rotateClassroomCode(form: FormData): Promise<ActionNotice> {
  const days = parseExpiryDays(form.get("expiryDays"));
  return classroomChange(form, "teacherRotateClassroomCode", "Join code changed. The previous code no longer works.", async (id) => days === undefined ? null
    : (await serverSupabase()).rpc("rotate_teacher_classroom_code", { p_classroom_id: id, p_expiry_days: days }));
}

export async function setClassroomArchived(form: FormData): Promise<ActionNotice> {
  const archived = form.get("archived") === "1";
  return classroomChange(form, "teacherUpdateClassroom", archived ? "Classroom archived. It is now read-only." : "Classroom restored.", async (id) =>
    (await serverSupabase()).rpc("set_teacher_classroom_archived", { p_classroom_id: id, p_archived: archived }));
}

export async function decideJoinRequest(form: FormData): Promise<ActionNotice> {
  const studentId = form.get("studentId");
  const approve = form.get("approve") === "1";
  return classroomChange(form, "teacherDecideJoinRequest", approve ? "Request approved. The student is now enrolled." : "Request rejected.", async (id) => isUuid(studentId)
    ? (await serverSupabase()).rpc("decide_classroom_join_request", { p_classroom_id: id, p_student_id: studentId, p_approve: approve }) : null);
}

/** Approves the ticked students. Each is decided on its own, so one who can't join doesn't stop the rest. */
export async function approveJoinRequests(form: FormData): Promise<ActionNotice> {
  const viewer = await teacher("/teacher/classroom");
  const classroomId = form.get("classroomId");
  const studentIds = [...new Set(form.getAll("studentId"))].filter(isUuid);
  if (!isUuid(classroomId) || !studentIds.length || studentIds.length > MAX_BULK_APPROVALS) return refused();
  const left = { full: 0, studentLimit: 0, gone: 0, failed: 0 };
  let approved = 0;
  try {
    // One click counts once towards the hourly limit, however many students it approves.
    if (!(await allow("teacherDecideJoinRequest", viewer.id))) return refused("rate");
    const supabase = await serverSupabase();
    const decide = async (studentId: string) => {
      const { error } = await supabase.rpc("decide_classroom_join_request", { p_classroom_id: classroomId, p_student_id: studentId, p_approve: true });
      if (!error) approved += 1;
      else if (error.code === "HH010") left.full += 1;
      else if (error.code === "HH011") left.studentLimit += 1;
      else if (error.code === "P0002") left.gone += 1;
      else {
        left.failed += 1;
        console.warn("[classroom] approve-several: " + (error.code ?? "error"));
      }
    };
    // A few at a time: quick for a whole class without flooding the database.
    for (let i = 0; i < studentIds.length; i += 5) await Promise.all(studentIds.slice(i, i + 5).map(decide));
  } catch (error) {
    console.warn("[classroom] approve-several: " + (error as Error).name);
    refreshClassroomPages(classroomId);
    return refused();
  }
  refreshClassroomPages(classroomId);
  return bulkApprovalNotice(approved, left);
}

export async function removeClassroomMember(form: FormData): Promise<ActionNotice> {
  const studentId = form.get("studentId");
  return classroomChange(form, "teacherRemoveClassroomMember", "Student removed from this classroom.", async (id) => {
    if (!isUuid(studentId)) return null;
    // RLS allows deleting memberships only from classrooms this teacher owns.
    const { data, error } = await (await serverSupabase()).from("teacher_classroom_memberships")
      .delete().eq("classroom_id", id).eq("student_id", studentId).select("student_id").maybeSingle();
    return { error: error ?? (data ? null : { code: "P0002" }) };
  });
}

/** Deletes a classroom after the teacher retypes its name. Lessons and files stay in the library. */
export async function deleteClassroom(form: FormData): Promise<ActionNotice> {
  const viewer = await teacher("/teacher/classroom");
  const classroomId = form.get("classroomId");
  const confirmName = form.get("confirmName");
  if (!isUuid(classroomId)) return refused();
  if (typeof confirmName !== "string" || !confirmName.trim()) return refused("confirm");
  try {
    if (!(await allow("teacherUpdateClassroom", viewer.id))) return refused("rate");
    const { error } = await (await serverSupabase()).rpc("delete_teacher_classroom", { p_classroom_id: classroomId, p_confirm_name: confirmName });
    if (error) {
      console.warn("[classroom] delete: " + (error.code ?? "error"));
      return refused(error.code === "22023" ? "confirm" : errorParam(error.code));
    }
  } catch (error) {
    console.warn("[classroom] delete: " + (error as Error).name);
    return refused();
  }
  refreshClassroomPages();
  redirect(withNotice("/teacher/classroom", "deleted"));
}

// ---------------------------------------------------------------- teachers: sharing

const shareNotice = (shared: boolean) => shared ? "Shared. Students in that classroom can open it now." : "Sharing stopped. Students in that classroom can no longer open it.";

export async function shareTeacherLesson(form: FormData): Promise<ActionNotice> {
  const lessonId = form.get("lessonId");
  const shared = form.get("shared") === "1";
  return classroomChange(form, "teacherShareLesson", shareNotice(shared), async (id) => isUuid(lessonId)
    ? (await serverSupabase()).rpc("set_classroom_lesson_share", { p_lesson_id: lessonId, p_classroom_id: id, p_shared: shared }) : null);
}

export async function shareTeacherMaterial(form: FormData): Promise<ActionNotice> {
  const materialId = form.get("materialId");
  const shared = form.get("shared") === "1";
  return classroomChange(form, "teacherShareMaterial", shareNotice(shared), async (id) => isUuid(materialId)
    ? (await serverSupabase()).rpc("set_classroom_material_share", { p_material_id: materialId, p_classroom_id: id, p_shared: shared }) : null);
}
