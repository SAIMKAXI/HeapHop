import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";

export const dynamic = "force-dynamic";

// Sends the browser to a short-lived signed Storage link that downloads the original file.
// Files never pass through this server, so their size doesn't matter (Vercel limits responses).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireViewer("/materials/" + id + "/download");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await serverSupabase();
  const { data: material, error } = await supabase.from("teacher_materials")
    .select("file_name, storage_path").eq("id", id).maybeSingle();
  if (error || !material) notFound();
  const { data: link } = await supabase.storage.from("teacher-materials")
    .createSignedUrl(material.storage_path, 60, { download: material.file_name });
  if (!link?.signedUrl) notFound();
  redirect(link.signedUrl);
}
