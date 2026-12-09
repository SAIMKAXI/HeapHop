import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";

export const dynamic = "force-dynamic";

function safeDisposition(fileName: string, inline: boolean): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/[!'()*]/g, (char) =>
    "%" + char.charCodeAt(0).toString(16).toUpperCase());
  return (inline ? "inline" : "attachment") + "; filename=\"" + ascii + "\"; filename*=UTF-8''" + encoded;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const forceDownload = new URL(request.url).searchParams.get("download") === "1";
  await requireViewer("/materials/" + id + "/download");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();

  const supabase = await serverSupabase();
  const { data: material, error } = await supabase.from("teacher_materials")
    .select("id, file_name, mime_type, storage_path")
    .eq("id", id).maybeSingle();
  if (error || !material) notFound();

  const { data: file, error: downloadError } = await supabase.storage
    .from("teacher-materials").download(material.storage_path);
  if (downloadError || !file) notFound();

  return new Response(file.stream(), {
    status: 200,
    headers: {
      "Content-Type": material.mime_type,
      "Content-Length": String(file.size),
      "Content-Disposition": safeDisposition(material.file_name, !forceDownload && (material.mime_type === "application/pdf" || material.mime_type === "text/plain")),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
