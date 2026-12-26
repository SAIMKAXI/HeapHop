"use server";
import { withNotice } from "@/server/notice";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  formatBytes, TEACHER_STORAGE_QUOTA_BYTES, validateTeacherMaterial, validateTeacherMaterialDetails, validateTeacherMaterialMetadata,
  type MaterialEditState,
} from "@/core/teacher-materials";
import { allow } from "@/server/rate-limit";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { isUuid } from "@/server/validate";

// Uploading takes three steps, so files up to 10 MiB never pass through our server (Vercel
// refuses request bodies over 4.5 MB):
//   1. prepareMaterialUpload checks the title, file name, size and the teacher's 200 MiB total,
//      then asks Storage for a one-time upload link to <teacher id>/<new id>.<ext>. Storage
//      creates it only if the teacher's own upload policy allows that path.
//   2. The browser sends the file straight to that link.
//   3. finishMaterialUpload reads the stored file back, checks its contents (PDF signature, Word
//      structure, UTF-8 C++ text) and size, and records it. Anything that fails is deleted.

export interface UploadStart { ok?: boolean; error?: string; materialId?: string; uploadUrl?: string; contentType?: string }
export interface UploadFinish { ok?: boolean; error?: string; next?: string }

type UploadFields = { title: unknown; description: unknown; fileName: unknown; fileSize: unknown; topicSlug: unknown };

const UPLOAD_BROKEN = "The upload could not be completed. Please try again.";

function firstError(errors: { title?: string; description?: string; file?: string }): string {
  return errors.title ?? errors.description ?? errors.file ?? UPLOAD_BROKEN;
}

export async function prepareMaterialUpload(fields: UploadFields): Promise<UploadStart> {
  const viewer = await requireViewer("/teacher/materials/new");
  if (viewer.role !== "teacher") return { error: UPLOAD_BROKEN };
  const parsed = validateTeacherMaterialMetadata(fields);
  if (!parsed.metadata) return { error: firstError(parsed.errors) };
  try {
    if (!(await allow("teacherUploadMaterial", viewer.id))) return { error: "Too many uploads. Wait a while and try again." };
    const supabase = await serverSupabase();
    const { data: sizes, error: sizeError } = await supabase.from("teacher_materials").select("size_bytes").eq("teacher_id", viewer.id);
    if (sizeError) return { error: UPLOAD_BROKEN };
    const used = (sizes ?? []).reduce((sum, row) => sum + Number(row.size_bytes ?? 0), 0);
    if (used + parsed.metadata.sizeBytes > TEACHER_STORAGE_QUOTA_BYTES) {
      return { error: `This file doesn't fit: you have used ${formatBytes(used)} of your ${formatBytes(TEACHER_STORAGE_QUOTA_BYTES)}. Delete files you no longer need first.` };
    }
    const materialId = randomUUID();
    const path = `${viewer.id}/${materialId}.${parsed.metadata.extension}`;
    const { data, error } = await supabase.storage.from("teacher-materials").createSignedUploadUrl(path);
    if (error || !data?.signedUrl) {
      console.warn("[teacher] material-upload-link: " + (error?.name ?? "missing"));
      return { error: UPLOAD_BROKEN };
    }
    return { ok: true, materialId, uploadUrl: data.signedUrl, contentType: parsed.metadata.mimeType };
  } catch (error) {
    console.warn("[teacher] material-upload-link: " + (error as Error).name);
    return { error: UPLOAD_BROKEN };
  }
}

export async function finishMaterialUpload(fields: UploadFields & { materialId: unknown }): Promise<UploadFinish> {
  const viewer = await requireViewer("/teacher/materials/new");
  if (viewer.role !== "teacher" || !isUuid(fields.materialId)) return { error: UPLOAD_BROKEN };
  const parsed = validateTeacherMaterialMetadata(fields);
  if (!parsed.metadata) return { error: firstError(parsed.errors) };
  const supabase = await serverSupabase();
  const storagePath = `${viewer.id}/${fields.materialId}.${parsed.metadata.extension}`;
  const discard = async () => { await supabase.storage.from("teacher-materials").remove([storagePath]); };
  try {
    const { data: file, error: readError } = await supabase.storage.from("teacher-materials").download(storagePath);
    if (readError || !file) return { error: "The file did not arrive. Please upload it again." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const checked = validateTeacherMaterial({ ...fields, fileSize: bytes.byteLength, bytes });
    if (!checked.input || bytes.byteLength !== parsed.metadata.sizeBytes) {
      await discard();
      return { error: checked.errors.file ?? "The uploaded file size did not match its contents." };
    }
    const { error: insertError } = await supabase.from("teacher_materials").insert({
      id: fields.materialId,
      teacher_id: viewer.id,
      title: checked.input.title,
      description: checked.input.description,
      file_name: checked.input.fileName,
      file_extension: checked.input.extension,
      mime_type: checked.input.mimeType,
      storage_path: storagePath,
      size_bytes: checked.input.sizeBytes,
      topic_slug: checked.input.topicSlug,
    });
    if (insertError) {
      await discard();
      console.warn("[teacher] material-metadata: " + insertError.code);
      if (insertError.code === "HH020") return { error: `You can store at most ${formatBytes(TEACHER_STORAGE_QUOTA_BYTES)} of files. Delete files you no longer need first.` };
      return { error: UPLOAD_BROKEN };
    }
  } catch (error) {
    await discard().catch(() => {});
    console.warn("[teacher] material-upload: " + (error as Error).name);
    return { error: UPLOAD_BROKEN };
  }
  revalidatePath("/teacher/materials");
  revalidatePath("/teacher/classroom");
  revalidatePath("/learn");
  revalidatePath("/classroom");
  return { ok: true, next: withNotice("/teacher/materials", "uploaded") };
}

/** Changes a file's title, description and Learn module. The file itself stays as it was uploaded. */
export async function updateTeacherMaterial(_previous: MaterialEditState, form: FormData): Promise<MaterialEditState> {
  const viewer = await requireViewer("/teacher");
  const materialId = form.get("materialId");
  if (viewer.role !== "teacher" || !isUuid(materialId)) return { error: "That file could not be found." };
  const { values, errors, details } = validateTeacherMaterialDetails({ title: form.get("title"), description: form.get("description"), topicSlug: form.get("topicSlug") });
  if (!details) return { fields: errors, values };
  const failed = { error: "Your changes could not be saved. Please try again.", values };
  try {
    // Shares the limit for saving lessons: both are edits to the teacher's own content.
    if (!(await allow("teacherWriteLesson", viewer.id))) return { error: "Too many changes. Wait a while and try again.", values };
    const { data, error } = await (await serverSupabase()).from("teacher_materials")
      .update({ title: details.title, description: details.description, topic_slug: details.topicSlug })
      .eq("id", materialId).eq("teacher_id", viewer.id).select("id").maybeSingle();
    if (error) {
      console.warn("[teacher] material-update: " + (error.code ?? "error"));
      return failed;
    }
    if (!data) return { error: "That file no longer exists.", values };
  } catch (error) {
    console.warn("[teacher] material-update: " + (error as Error).name);
    return failed;
  }
  revalidatePath("/teacher/materials");
  revalidatePath("/teacher/classroom");
  revalidatePath("/learn");
  revalidatePath("/classroom");
  redirect(withNotice("/teacher/materials", "updatedMaterial"));
}

export async function deleteTeacherMaterial(form: FormData): Promise<void> {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") redirect("/teacher");
  const materialId = form.get("materialId");
  if (!isUuid(materialId)) redirect(withNotice("/teacher/materials", "error:failed"));

  try {
    if (!(await allow("teacherDeleteMaterial", viewer.id))) redirect(withNotice("/teacher/materials", "error:deleteRate"));
    const supabase = await serverSupabase();
    const { data: material, error: readError } = await supabase.from("teacher_materials")
      .select("id, storage_path").eq("id", materialId).eq("teacher_id", viewer.id).maybeSingle();
    if (readError) {
      console.warn("[teacher] material-delete-read: " + (readError.code ?? "error"));
      redirect(withNotice("/teacher/materials", "error:deleteFailed"));
    }
    // Already deleted (another tab, or a second click): nothing to do, and the page shows the list as it is now.
    if (!material) redirect(withNotice("/teacher/materials", "error:deleteGone"));

    const { data: deleted, error: deleteError } = await supabase.from("teacher_materials")
      .delete().eq("id", materialId).eq("teacher_id", viewer.id).select("id").maybeSingle();
    if (deleteError || !deleted) {
      console.warn("[teacher] material-delete: " + (deleteError?.code ?? "no row deleted"));
      redirect(withNotice("/teacher/materials", "error:deleteFailed"));
    }

    const { data: removed, error: storageError } = await supabase.storage.from("teacher-materials").remove([material.storage_path]);
    if (storageError) console.warn("[teacher] material-object-cleanup: " + storageError.name);
    // Storage answers "nothing removed" (not an error) when its policies refuse the delete.
    else if (!removed?.length) console.warn("[teacher] material-object-cleanup: nothing removed");
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.warn("[teacher] material-delete: " + (error as Error).name);
    redirect(withNotice("/teacher/materials", "error:deleteFailed"));
  }

  revalidatePath("/teacher/materials");
  revalidatePath("/teacher/classroom");
  revalidatePath("/learn");
  revalidatePath("/classroom");
  redirect(withNotice("/teacher/materials", "deletedMaterial"));
}
