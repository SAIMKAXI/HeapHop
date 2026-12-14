"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { validateTeacherMaterial } from "@/core/teacher-materials";
import { allow } from "@/server/rate-limit";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";

const UPLOAD_ERROR = "/teacher/materials/new?error=1";

export async function uploadTeacherMaterial(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher/materials/new");
  if (viewer.role !== "teacher") redirect("/teacher");
  const file = form.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") redirect(UPLOAD_ERROR);
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > 20 * 1024 * 1024) redirect("/teacher/materials/new?error=size");

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    redirect(UPLOAD_ERROR);
  }
  const parsed = validateTeacherMaterial({
    title: form.get("title"),
    description: form.get("description"),
    fileName: file.name,
    fileSize: file.size,
    bytes,
    topicSlug: form.get("topicSlug"),
  });
  if (!parsed.input) redirect(UPLOAD_ERROR);

  try {
    if (!(await allow("teacherUploadMaterial", viewer.id))) redirect("/teacher/materials/new?error=rate");
    const supabase = await serverSupabase();
    const id = randomUUID();
    const storagePath = viewer.id + "/" + id + "." + parsed.input.extension;
    const uploadBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(uploadBuffer).set(bytes);
    const uploadBody = new Blob([uploadBuffer], { type: parsed.input.mimeType });
    const { error: uploadError } = await supabase.storage.from("teacher-materials").upload(
      storagePath, uploadBody, { contentType: parsed.input.mimeType, upsert: false },
    );
    if (uploadError) {
      console.warn("[teacher] material-upload: " + (uploadError.name ?? uploadError.message));
      redirect(UPLOAD_ERROR);
    }

    const { error: insertError } = await supabase.from("teacher_materials").insert({
      id,
      teacher_id: viewer.id,
      title: parsed.input.title,
      description: parsed.input.description,
      file_name: parsed.input.fileName,
      file_extension: parsed.input.extension,
      mime_type: parsed.input.mimeType,
      storage_path: storagePath,
      size_bytes: parsed.input.sizeBytes,
      topic_slug: parsed.input.topicSlug,
    });
    if (insertError) {
      await supabase.storage.from("teacher-materials").remove([storagePath]);
      console.warn("[teacher] material-metadata: " + insertError.code);
      redirect(UPLOAD_ERROR);
    }
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[teacher] material-upload: " + (error as Error).name);
    redirect(UPLOAD_ERROR);
  }

  revalidatePath("/teacher");
  revalidatePath("/teacher/classroom");
  revalidatePath("/learn");
  revalidatePath("/classroom");
  redirect("/teacher?uploaded=1");
}

export async function deleteTeacherMaterial(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") redirect("/teacher");
  const materialId = form.get("materialId");
  if (!isUuid(materialId)) redirect("/teacher?error=1");

  try {
    if (!(await allow("teacherDeleteMaterial", viewer.id))) redirect("/teacher?error=rate");
    const supabase = await serverSupabase();
    const { data: material, error: readError } = await supabase.from("teacher_materials")
      .select("id, storage_path").eq("id", materialId).eq("teacher_id", viewer.id).maybeSingle();
    if (readError || !material) redirect("/teacher?error=1");

    const { data: deleted, error: deleteError } = await supabase.from("teacher_materials")
      .delete().eq("id", materialId).eq("teacher_id", viewer.id).select("id").maybeSingle();
    if (deleteError || !deleted) redirect("/teacher?error=1");

    const { data: removed, error: storageError } = await supabase.storage.from("teacher-materials").remove([material.storage_path]);
    if (storageError) console.warn("[teacher] material-object-cleanup: " + storageError.name);
    // Storage answers "nothing removed" (not an error) when its policies refuse the delete.
    else if (!removed?.length) console.warn("[teacher] material-object-cleanup: nothing removed");
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[teacher] material-delete: " + (error as Error).name);
    redirect("/teacher?error=1");
  }

  revalidatePath("/teacher");
  revalidatePath("/teacher/classroom");
  revalidatePath("/learn");
  revalidatePath("/classroom");
  redirect("/teacher?deletedMaterial=1");
}
