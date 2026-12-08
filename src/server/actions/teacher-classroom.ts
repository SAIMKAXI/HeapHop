"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { allow } from "@/server/rate-limit";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";

export async function joinTeacherClassroom(form: FormData): Promise<void> {
  const viewer = await requireViewer("/classroom");
  if (viewer.role !== "student") redirect("/classroom?error=role");
  const raw = form.get("joinCode");
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!/^[A-F0-9]{10}$/.test(code)) redirect("/classroom?error=code");
  try {
    if (!(await allow("studentJoinClassroom", viewer.id))) redirect("/classroom?error=rate");
    const { error } = await (await serverSupabase()).rpc("join_teacher_classroom", { p_join_code: code });
    if (error) {
      console.warn("[classroom] join: " + (error.code ?? "error"));
      redirect("/classroom?error=code");
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[classroom] join: " + (error as Error).name);
    redirect("/classroom?error=code");
  }
  revalidatePath("/classroom");
  redirect("/classroom?joined=1");
}

export async function shareTeacherLesson(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") redirect("/teacher");
  const lessonId = form.get("lessonId");
  const shared = form.get("shared") === "1";
  if (!isUuid(lessonId)) redirect("/teacher/classroom?error=1");
  try {
    if (!(await allow("teacherShareLesson", viewer.id))) redirect("/teacher/classroom?error=rate");
    const { data, error } = await (await serverSupabase()).from("teacher_lessons")
      .update({ shared_at: shared ? new Date().toISOString() : null })
      .eq("id", lessonId).eq("teacher_id", viewer.id).select("id").maybeSingle();
    if (error || !data) {
      if (error) console.warn("[classroom] share: " + (error.code ?? "error"));
      redirect("/teacher/classroom?error=1");
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[classroom] share: " + (error as Error).name);
    redirect("/teacher/classroom?error=1");
  }
  revalidatePath("/teacher/classroom");
  revalidatePath("/classroom");
  redirect("/teacher/classroom?updated=1");
}

export async function shareTeacherMaterial(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") redirect("/teacher");
  const materialId = form.get("materialId");
  const shared = form.get("shared") === "1";
  if (!isUuid(materialId)) redirect("/teacher/classroom?error=1");
  try {
    if (!(await allow("teacherShareMaterial", viewer.id))) redirect("/teacher/classroom?error=rate");
    const { data, error } = await (await serverSupabase()).from("teacher_materials")
      .update({ shared_at: shared ? new Date().toISOString() : null })
      .eq("id", materialId).eq("teacher_id", viewer.id).select("id").maybeSingle();
    if (error || !data) {
      if (error) console.warn("[classroom] material-share: " + error.code);
      redirect("/teacher/classroom?error=1");
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[classroom] material-share: " + (error as Error).name);
    redirect("/teacher/classroom?error=1");
  }
  revalidatePath("/teacher");
  revalidatePath("/teacher/classroom");
  revalidatePath("/classroom");
  revalidatePath("/learn");
  redirect("/teacher/classroom?updated=1");
}

export async function removeClassroomMember(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") redirect("/teacher");
  const studentId = form.get("studentId");
  if (!isUuid(studentId)) redirect("/teacher/classroom?error=1");

  try {
    if (!(await allow("teacherRemoveClassroomMember", viewer.id))) redirect("/teacher/classroom?error=rate");
    const { data, error } = await (await serverSupabase()).from("teacher_classroom_memberships")
      .delete().eq("student_id", studentId).select("student_id").maybeSingle();
    if (error || !data) {
      if (error) console.warn("[classroom] remove-member: " + (error.code ?? "error"));
      redirect("/teacher/classroom?error=1");
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[classroom] remove-member: " + (error as Error).name);
    redirect("/teacher/classroom?error=1");
  }

  revalidatePath("/teacher/classroom");
  revalidatePath("/classroom");
  revalidatePath("/learn");
  redirect("/teacher/classroom?removed=1");
}

export async function rotateClassroomCode(): Promise<void> {
  const viewer = await requireViewer("/teacher/classroom");
  if (viewer.role !== "teacher") redirect("/teacher");
  try {
    if (!(await allow("teacherRotateClassroomCode", viewer.id))) redirect("/teacher/classroom?error=rate");
    const { error } = await (await serverSupabase()).rpc("rotate_teacher_classroom_invite_code");
    if (error) {
      console.warn("[classroom] rotate: " + (error.code ?? "error"));
      redirect("/teacher/classroom?error=1");
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[classroom] rotate: " + (error as Error).name);
    redirect("/teacher/classroom?error=1");
  }
  revalidatePath("/teacher/classroom");
  redirect("/teacher/classroom?rotated=1");
}
