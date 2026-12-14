"use server";
// Classroom actions for teachers (several classrooms, join requests, codes, archiving and
// per-classroom sharing) and students (request to join, cancel a request).
// Every RPC re-checks the caller's role, ownership, archive state and two-factor session.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { allow } from "@/server/rate-limit";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";
import { parseExpiryDays } from "@/core/classrooms";

const isRedirect = (error: unknown) => (error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT");
const classroomPath = (id: string) => `/teacher/classroom/${id}`;

function refreshClassroomPages(id?: string) {
  revalidatePath("/teacher");
  revalidatePath("/teacher/classroom");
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
  return "1";
}

// ---------------------------------------------------------------- students

export async function joinTeacherClassroom(form: FormData): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") redirect("/classroom?error=role");
  const raw = form.get("joinCode");
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!/^[A-F0-9]{10}$/.test(code)) redirect("/classroom?error=code");
  let outcome = "requested";
  try {
    if (!(await allow("studentJoinClassroom", viewer.id))) redirect("/classroom?error=rate");
    const supabase = await serverSupabase();
    const { data: classroomId, error } = await supabase.rpc("join_teacher_classroom", { p_join_code: code });
    if (error) {
      console.warn("[classroom] join: " + (error.code ?? "error"));
      const reason = { "54000": "busy", HH010: "full", HH011: "three", HH012: "attempts", HH013: "wait" }[error.code ?? ""] ?? "code";
      redirect(`/classroom?error=${reason}`);
    }
    if (isUuid(classroomId)) {
      const { data: member } = await supabase.from("teacher_classroom_memberships")
        .select("classroom_id").eq("classroom_id", classroomId).eq("student_id", viewer.id).maybeSingle();
      if (member) outcome = "member";
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] join: " + (error as Error).name);
    redirect("/classroom?error=code");
  }
  revalidatePath("/classroom");
  redirect(outcome === "member" ? "/classroom?already=1" : "/classroom?requested=1");
}

export async function cancelJoinRequest(form: FormData): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") redirect("/classroom?error=role");
  const classroomId = form.get("classroomId");
  if (!isUuid(classroomId)) redirect("/classroom?error=1");
  try {
    if (!(await allow("studentCancelJoinRequest", viewer.id))) redirect("/classroom?error=rate");
    const { error } = await (await serverSupabase()).from("teacher_classroom_join_requests")
      .delete().eq("classroom_id", classroomId).eq("student_id", viewer.id);
    if (error) {
      console.warn("[classroom] cancel: " + (error.code ?? "error"));
      redirect("/classroom?error=1");
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] cancel: " + (error as Error).name);
    redirect("/classroom?error=1");
  }
  revalidatePath("/classroom");
  redirect("/classroom?cancelled=1");
}

// ---------------------------------------------------------------- teachers: classrooms

export async function createClassroom(form: FormData): Promise<void> {
  const viewer = await teacher("/teacher/classroom");
  const name = form.get("name");
  const days = parseExpiryDays(form.get("expiryDays"));
  if (typeof name !== "string" || days === undefined) redirect("/teacher/classroom?error=input");
  let created: string | null = null;
  try {
    if (!(await allow("teacherCreateClassroom", viewer.id))) redirect("/teacher/classroom?error=rate");
    const { data, error } = await (await serverSupabase()).rpc("create_teacher_classroom", { p_name: name, p_expiry_days: days });
    if (error || !isUuid(data)) {
      if (error) console.warn("[classroom] create: " + (error.code ?? "error"));
      redirect(`/teacher/classroom?error=${errorParam(error?.code)}`);
    }
    created = data;
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] create: " + (error as Error).name);
    redirect("/teacher/classroom?error=1");
  }
  refreshClassroomPages();
  redirect(`${classroomPath(created)}?created=1`);
}

/** Runs one classroom RPC for the classroom in the form, then returns to its page with a notice. */
async function classroomChange(
  form: FormData,
  rule: "teacherUpdateClassroom" | "teacherRotateClassroomCode" | "teacherDecideJoinRequest" | "teacherShareLesson" | "teacherShareMaterial",
  notice: string,
  run: (classroomId: string) => Promise<{ error: { code?: string } | null } | null>,
): Promise<void> {
  const viewer = await teacher("/teacher/classroom");
  const classroomId = form.get("classroomId");
  if (!isUuid(classroomId)) redirect("/teacher/classroom?error=1");
  const back = classroomPath(classroomId);
  try {
    if (!(await allow(rule, viewer.id))) redirect(`${back}?error=rate`);
    // run() returns null when the submitted form values are invalid.
    const result = await run(classroomId);
    if (!result) redirect(`${back}?error=input`);
    const { error } = result;
    if (error) {
      console.warn(`[classroom] ${rule}: ${error.code ?? "error"}`);
      redirect(`${back}?error=${errorParam(error.code)}`);
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn(`[classroom] ${rule}: ${(error as Error).name}`);
    redirect(`${back}?error=1`);
  }
  refreshClassroomPages(classroomId);
  redirect(`${back}?${notice}=1`);
}

export async function renameClassroom(form: FormData): Promise<void> {
  const name = form.get("name");
  await classroomChange(form, "teacherUpdateClassroom", "renamed", async (id) => typeof name === "string"
    ? (await serverSupabase()).rpc("rename_teacher_classroom", { p_classroom_id: id, p_name: name }) : null);
}

export async function rotateClassroomCode(form: FormData): Promise<void> {
  const days = parseExpiryDays(form.get("expiryDays"));
  await classroomChange(form, "teacherRotateClassroomCode", "rotated", async (id) => days === undefined ? null
    : (await serverSupabase()).rpc("rotate_teacher_classroom_code", { p_classroom_id: id, p_expiry_days: days }));
}

export async function setClassroomArchived(form: FormData): Promise<void> {
  const archived = form.get("archived") === "1";
  await classroomChange(form, "teacherUpdateClassroom", archived ? "archived" : "restored", async (id) =>
    (await serverSupabase()).rpc("set_teacher_classroom_archived", { p_classroom_id: id, p_archived: archived }));
}

export async function decideJoinRequest(form: FormData): Promise<void> {
  const studentId = form.get("studentId");
  const approve = form.get("approve") === "1";
  await classroomChange(form, "teacherDecideJoinRequest", approve ? "approved" : "rejected", async (id) => isUuid(studentId)
    ? (await serverSupabase()).rpc("decide_classroom_join_request", { p_classroom_id: id, p_student_id: studentId, p_approve: approve }) : null);
}

export async function removeClassroomMember(form: FormData): Promise<void> {
  const viewer = await teacher("/teacher/classroom");
  const classroomId = form.get("classroomId");
  const studentId = form.get("studentId");
  if (!isUuid(classroomId) || !isUuid(studentId)) redirect("/teacher/classroom?error=1");
  const back = classroomPath(classroomId);
  try {
    if (!(await allow("teacherRemoveClassroomMember", viewer.id))) redirect(`${back}?error=rate`);
    // RLS allows deleting memberships only from classrooms this teacher owns.
    const { data, error } = await (await serverSupabase()).from("teacher_classroom_memberships")
      .delete().eq("classroom_id", classroomId).eq("student_id", studentId).select("student_id").maybeSingle();
    if (error || !data) {
      if (error) console.warn("[classroom] remove-member: " + (error.code ?? "error"));
      redirect(`${back}?error=1`);
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] remove-member: " + (error as Error).name);
    redirect(`${back}?error=1`);
  }
  refreshClassroomPages(classroomId);
  redirect(`${back}?removed=1`);
}

/** Deletes a classroom after the teacher retypes its name. Lessons and files stay in the library. */
export async function deleteClassroom(form: FormData): Promise<void> {
  const viewer = await teacher("/teacher/classroom");
  const classroomId = form.get("classroomId");
  const confirmName = form.get("confirmName");
  if (!isUuid(classroomId)) redirect("/teacher/classroom?error=1");
  const back = classroomPath(classroomId);
  if (typeof confirmName !== "string" || !confirmName.trim()) redirect(`${back}?error=confirm`);
  try {
    if (!(await allow("teacherUpdateClassroom", viewer.id))) redirect(`${back}?error=rate`);
    const { error } = await (await serverSupabase()).rpc("delete_teacher_classroom", { p_classroom_id: classroomId, p_confirm_name: confirmName });
    if (error) {
      console.warn("[classroom] delete: " + (error.code ?? "error"));
      redirect(`${back}?error=${error.code === "22023" ? "confirm" : errorParam(error.code)}`);
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.warn("[classroom] delete: " + (error as Error).name);
    redirect(`${back}?error=1`);
  }
  refreshClassroomPages();
  redirect("/teacher/classroom?deleted=1");
}

// ---------------------------------------------------------------- teachers: sharing

export async function shareTeacherLesson(form: FormData): Promise<void> {
  const lessonId = form.get("lessonId");
  const shared = form.get("shared") === "1";
  await classroomChange(form, "teacherShareLesson", "updated", async (id) => isUuid(lessonId)
    ? (await serverSupabase()).rpc("set_classroom_lesson_share", { p_lesson_id: lessonId, p_classroom_id: id, p_shared: shared }) : null);
}

export async function shareTeacherMaterial(form: FormData): Promise<void> {
  const materialId = form.get("materialId");
  const shared = form.get("shared") === "1";
  await classroomChange(form, "teacherShareMaterial", "updated", async (id) => isUuid(materialId)
    ? (await serverSupabase()).rpc("set_classroom_material_share", { p_material_id: materialId, p_classroom_id: id, p_shared: shared }) : null);
}
