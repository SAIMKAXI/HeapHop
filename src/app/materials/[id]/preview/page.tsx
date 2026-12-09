import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { extractDocxText } from "@/server/docx-preview";

export const dynamic = "force-dynamic";

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export default async function MaterialPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireViewer("/materials/" + id + "/preview");
  if (!isUuid(id)) notFound();

  const supabase = await serverSupabase();
  const { data: material, error } = await supabase.from("teacher_materials")
    .select("id, title, file_name, mime_type, storage_path, size_bytes")
    .eq("id", id)
    .maybeSingle();
  if (error || !material) notFound();

  const { data: file, error: fileError } = await supabase.storage
    .from("teacher-materials")
    .download(material.storage_path);
  if (fileError || !file) notFound();

  const downloadHref = "/materials/" + id + "/download?download=1";
  let textPreview: string | null = null;
  let previewError = false;
  let textTruncated = false;
  if (material.mime_type === "text/plain") {
    textPreview = await file.text();
  } else if (material.mime_type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    try {
      textPreview = extractDocxText(new Uint8Array(await file.arrayBuffer()));
      if (!textPreview.trim()) previewError = true;
    } catch {
      previewError = true;
    }
  }


  if (textPreview !== null && textPreview.length > 200_000) {
    textPreview = textPreview.slice(0, 200_000);
    textTruncated = true;
  }

  return (
    <main className="min-h-dvh bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/learn" className="text-sm font-semibold text-muted-foreground hover:text-accent">← Back to Learn</Link>
        <header className="mt-5 flex flex-wrap items-start justify-between gap-4 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">TEACHING MATERIAL</p>
            <h1 className="mt-2 break-words text-2xl font-bold">{material.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{material.file_name} · {Math.max(1, Math.ceil(material.size_bytes / 1024))} KB</p>
          </div>
          <a href={downloadHref} className="inline-flex min-h-10 items-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90">Download original</a>
        </header>

        {material.mime_type === "application/pdf" ? (
          <iframe title={material.title} src={"/materials/" + id + "/download"} className="mt-5 h-[78dvh] min-h-[480px] w-full rounded-2xl border-2 border-card-border bg-card" />
        ) : material.mime_type === "text/plain" ? (
          <section className="mt-5 overflow-hidden rounded-2xl border-2 border-card-border bg-card">
            <div className="border-b border-card-border px-4 py-3 text-xs font-semibold text-muted-foreground">TEXT PREVIEW</div>
            <pre className="max-h-[78dvh] overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-sm leading-6">{textPreview}</pre>
            {textTruncated && <p className="border-t border-card-border px-5 py-3 text-xs text-muted-foreground">Preview shortened to the first 200,000 characters. Download the original file to read the remainder.</p>}
          </section>
        ) : (
          <section className="mt-5 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6">
            <p className="text-sm font-semibold">Word document preview</p>
            {previewError
              ? <p className="mt-2 text-sm text-muted-foreground">This document could not be converted into a text preview. Download the original file to view it.</p>
              : <p className="mt-2 text-sm text-muted-foreground">A readable text preview is shown below. Complex Word formatting, images and embedded objects are not reproduced.</p>}
            {textPreview && <pre className="mt-4 max-h-[78dvh] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-card-border bg-background p-4 font-sans text-sm leading-7">{textPreview}</pre>}
            {textTruncated && <p className="mt-3 text-xs text-muted-foreground">Preview shortened to the first 200,000 characters. Download the original file to read the remainder.</p>}
          </section>
        )}
      </div>
    </main>
  );
}
