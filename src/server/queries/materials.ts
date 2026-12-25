// Reads of teacher files: the rows, and short-lived links to the stored files.
// The database's RLS policies decide which rows and files the visitor may see.
import type { TeacherMaterialRecord } from "@/core/teacher-materials";
import type { Viewer } from "../session";
import { serverSupabase } from "../supabase";

/**
 * The files shown in Learn: a teacher's own, or those shared with a student's classrooms.
 * With `topic`, only the files assigned to that Learn module.
 */
export async function learnMaterials(viewer: Viewer | null, topic?: string): Promise<{
  materials: TeacherMaterialRecord[];
  audience?: "teacher" | "student";
}> {
  if (!viewer?.mfaDone || (viewer.role !== "teacher" && viewer.role !== "student")) return { materials: [] };
  const audience = viewer.role;
  let query = (await serverSupabase()).from("teacher_materials")
    .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, topic_slug, created_at");
  query = audience === "teacher" ? query.eq("teacher_id", viewer.id) : query.not("shared_at", "is", null);
  if (topic) query = query.eq("topic_slug", topic);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) console.warn(`[learn] ${audience}-materials: ${error.code}`);
  return { audience, materials: error ? [] : (data ?? []) as TeacherMaterialRecord[] };
}

/** What a teacher wrote about one of their files, for editing it. */
export async function teacherMaterial(id: string) {
  const { data, error } = await (await serverSupabase()).from("teacher_materials")
    .select("id, title, description, file_name, topic_slug")
    .eq("id", id)
    .maybeSingle();
  if (error) console.warn(`[teacher] material-read: ${error.code ?? "error"}`);
  return error ? null : data as Pick<TeacherMaterialRecord, "id" | "title" | "description" | "file_name" | "topic_slug"> | null;
}

/** How much of their storage a teacher has used. */
export async function usedStorageBytes(teacherId: string): Promise<number> {
  const { data } = await (await serverSupabase()).from("teacher_materials").select("size_bytes").eq("teacher_id", teacherId);
  return (data ?? []).reduce((sum, row) => sum + Number(row.size_bytes ?? 0), 0);
}

/** One file's details, or null if it doesn't exist or the visitor may not see it. */
export async function materialById(id: string) {
  const { data, error } = await (await serverSupabase()).from("teacher_materials")
    .select("id, title, file_name, mime_type, storage_path, size_bytes")
    .eq("id", id)
    .maybeSingle();
  return error ? null : data;
}

/** A signed Storage link that stops working after `seconds`. With `downloadAs`, it saves the file under that name. */
export async function materialLink(storagePath: string, seconds: number, downloadAs?: string): Promise<string | null> {
  const { data } = await (await serverSupabase()).storage.from("teacher-materials")
    .createSignedUrl(storagePath, seconds, downloadAs === undefined ? undefined : { download: downloadAs });
  return data?.signedUrl ?? null;
}

/** The stored file itself, or null if it can't be read. */
export async function materialFile(storagePath: string): Promise<Blob | null> {
  const { data, error } = await (await serverSupabase()).storage.from("teacher-materials").download(storagePath);
  return error ? null : data;
}
