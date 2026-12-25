import { notFound, redirect } from "next/navigation";
import { materialById, materialLink } from "@/server/queries/materials";
import { requireViewer } from "@/server/session";
import { isUuid } from "@/server/validate";

export const dynamic = "force-dynamic";

// Sends the browser to a short-lived signed Storage link that downloads the original file.
// Files never pass through this server, so their size doesn't matter (Vercel limits responses).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireViewer("/materials/" + id + "/download");
  if (!isUuid(id)) notFound();
  const material = await materialById(id);
  if (!material) notFound();
  const link = await materialLink(material.storage_path, 60, material.file_name);
  if (!link) notFound();
  redirect(link);
}
