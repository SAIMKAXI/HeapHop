"use server";
import { withNotice } from "@/server/notice";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { copyTitle, validateTeacherLessonDraft, type TeacherLessonFormState, type TeacherLessonRecord } from "@/core/teacher-lessons";
import { teacherLesson } from "@/server/queries/lessons";
import { allow } from "@/server/rate-limit";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";

const LESSONS = "/teacher/lessons";

function refreshLessonPages() {
  revalidatePath("/teacher");
  revalidatePath(LESSONS);
}

const TOO_MANY = "Too many lesson changes. Please wait and try again.";
const SAVE_FAILED = "Couldn't save this lesson draft. Check the fields and try again.";

export async function createTeacherLesson(
  _previous: TeacherLessonFormState,
  form: FormData,
): Promise<TeacherLessonFormState> {
  const viewer = await requireViewer("/teacher/lessons/new");
  if (viewer.role !== "teacher") return { error: "Not allowed." };

  const parsed = validateTeacherLessonDraft(form);
  if (Object.keys(parsed.fields).length || !parsed.input) return { fields: parsed.fields, values: parsed.values };

  try {
    if (!(await allow("teacherCreateLesson", viewer.id))) return { error: TOO_MANY, values: parsed.values };
    const { error } = await (await serverSupabase()).from("teacher_lessons").insert({
      teacher_id: viewer.id,
      title: parsed.input.title,
      summary: parsed.input.summary,
      topic: parsed.input.topic,
      code: parsed.input.code,
      program_input: parsed.input.programInput,
      checkpoints: parsed.input.checkpoints,
    });
    if (error) {
      console.warn(`[teacher] lesson-create: ${error.code ?? "error"}`);
      return { error: SAVE_FAILED, values: parsed.values };
    }
  } catch (error) {
    console.warn(`[teacher] lesson-create: ${(error as Error).name}`);
    return { error: SAVE_FAILED, values: parsed.values };
  }

  refreshLessonPages();
  redirect(withNotice(LESSONS, "created"));
}

export async function updateTeacherLesson(
  _previous: TeacherLessonFormState,
  form: FormData,
): Promise<TeacherLessonFormState> {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") return { error: "Not allowed." };

  const lessonId = form.get("lessonId");
  if (!isUuid(lessonId)) return { error: "That lesson draft could not be found." };

  const parsed = validateTeacherLessonDraft(form);
  if (Object.keys(parsed.fields).length || !parsed.input) return { fields: parsed.fields, values: parsed.values };

  try {
    if (!(await allow("teacherWriteLesson", viewer.id))) return { error: TOO_MANY, values: parsed.values };
    const { data, error } = await (await serverSupabase()).from("teacher_lessons")
      .update({
        title: parsed.input.title,
        summary: parsed.input.summary,
        topic: parsed.input.topic,
        code: parsed.input.code,
        program_input: parsed.input.programInput,
        checkpoints: parsed.input.checkpoints,
      })
      .eq("id", lessonId)
      .eq("teacher_id", viewer.id)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      if (error) console.warn(`[teacher] lesson-update: ${error.code ?? "error"}`);
      return { error: "That lesson draft could not be found or saved.", values: parsed.values };
    }
  } catch (error) {
    console.warn(`[teacher] lesson-update: ${(error as Error).name}`);
    return { error: SAVE_FAILED, values: parsed.values };
  }

  refreshLessonPages();
  revalidatePath(`/teacher/lessons/${lessonId}/edit`);
  if (form.get("then") === "preview") redirect(`/teacher/lessons/${lessonId}/preview`);
  redirect(withNotice(LESSONS, "updated"));
}

/** The teacher's saved lesson, for the check their browser makes before sharing it. */
export async function lessonToCheck(lessonId: string): Promise<TeacherLessonRecord | null> {
  const viewer = await requireViewer("/teacher");
  return viewer.role === "teacher" && isUuid(lessonId) ? teacherLesson(lessonId) : null;
}

/** Makes a private copy of a lesson and opens it. */
export async function duplicateTeacherLesson(form: FormData): Promise<void> {
  const viewer = await requireViewer(LESSONS);
  if (viewer.role !== "teacher") redirect("/teacher");
  const lessonId = form.get("lessonId");
  if (!isUuid(lessonId)) redirect(withNotice(LESSONS, "error:failed"));
  let copyId: string | undefined;
  try {
    if (!(await allow("teacherCreateLesson", viewer.id))) redirect(withNotice(LESSONS, "error:rate"));
    const lesson = await teacherLesson(lessonId);
    if (!lesson) redirect(withNotice(LESSONS, "error:failed"));
    const { data, error } = await (await serverSupabase()).from("teacher_lessons").insert({
      teacher_id: viewer.id,
      title: copyTitle(lesson.title),
      summary: lesson.summary,
      topic: lesson.topic,
      code: lesson.code,
      program_input: lesson.program_input,
      checkpoints: lesson.checkpoints,
    }).select("id").single();
    if (error) {
      console.warn(`[teacher] lesson-duplicate: ${error.code ?? "error"}`);
      redirect(withNotice(LESSONS, "error:failed"));
    }
    copyId = data.id;
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn(`[teacher] lesson-duplicate: ${(error as Error).name}`);
    redirect(withNotice(LESSONS, "error:failed"));
  }
  refreshLessonPages();
  redirect(`/teacher/lessons/${copyId}/edit`);
}

export async function deleteTeacherLesson(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") redirect("/teacher");

  const lessonId = form.get("lessonId");
  if (!isUuid(lessonId)) redirect(withNotice(LESSONS, "error:failed"));

  try {
    if (!(await allow("teacherDeleteLesson", viewer.id))) redirect(withNotice(LESSONS, "error:failed"));
    const { data, error } = await (await serverSupabase()).from("teacher_lessons")
      .delete()
      .eq("id", lessonId)
      .eq("teacher_id", viewer.id)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      if (error) console.warn(`[teacher] lesson-delete: ${error.code ?? "error"}`);
      redirect(withNotice(LESSONS, "error:failed"));
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn(`[teacher] lesson-delete: ${(error as Error).name}`);
    redirect(withNotice(LESSONS, "error:failed"));
  }

  refreshLessonPages();
  redirect(withNotice(LESSONS, "deleted"));
}
