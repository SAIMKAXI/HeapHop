import Link from "next/link";
import { notFound } from "next/navigation";
import { materialById, materialFile, materialLink } from "@/server/queries/materials";
import { requireViewer } from "@/server/session";
import { isUuid } from "@/server/validate";
import { extractDocxText } from "@/server/docx-preview";
import { formatBytes } from "@/core/teacher-materials";
import { FullScreenArea, OpenInEditor } from "./viewer-parts";

export const dynamic = "force-dynamic";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PREVIEW_CHARS = 200_000;

// Every file opens here, read-only. PDFs are shown by the browser's own viewer from a
// short-lived signed Storage link (the file never passes through our server, so size is no
// problem); Word files are shown as text; C++ files open in the editor.
export default async function MaterialPreviewPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const viewer = await requireViewer("/materials/" + id + "/preview");
  if (!isUuid(id)) notFound();

  const material = await materialById(id);
  if (!material) notFound();

  const back = viewer.role === "teacher" ? { href: "/teacher", label: "Teacher workspace" } : { href: "/classroom", label: "Classroom" };
  const isPdf = material.mime_type === "application/pdf";
  const isDocx = material.mime_type === DOCX;
  const isCpp = !isPdf && !isDocx;

  // Links last ten minutes: long enough to read, short enough that a copied link soon stops working.
  const [view, download] = await Promise.all([
    isPdf ? materialLink(material.storage_path, 600) : null,
    materialLink(material.storage_path, 600, material.file_name),
  ]);
  if (isPdf && !view) notFound();

  let text: string | null = null;
  let truncated = false;
  let unreadable = false;
  if (!isPdf) {
    const file = await materialFile(material.storage_path);
    if (!file) notFound();
    try {
      text = isDocx ? extractDocxText(new Uint8Array(await file.arrayBuffer())) : await file.text();
      if (!text.trim()) unreadable = true;
    } catch {
      unreadable = true;
    }
    if (text && text.length > PREVIEW_CHARS) {
      text = text.slice(0, PREVIEW_CHARS);
      truncated = true;
    }
  }
  const query = await searchParams;
  const stay = query.view === "code";

  return (
    <main className="min-h-dvh bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href={back.href} className="text-sm font-semibold text-muted-foreground hover:text-accent">← {back.label}</Link>
        <header className="mt-5 flex flex-wrap items-start justify-between gap-4 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">TEACHING MATERIAL</p>
            <h1 className="mt-2 break-words text-2xl font-bold">{material.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{material.file_name} · {formatBytes(material.size_bytes)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isCpp && text && !unreadable && <OpenInEditor title={material.title} code={text} auto={!stay} />}
            {download && <a href={download} className="inline-flex min-h-10 items-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent" data-download-material>Download original</a>}
          </div>
        </header>

        {isPdf ? (
          <FullScreenArea label="PDF">
            <iframe title={material.title} src={view!} className="block h-[78dvh] min-h-[480px] w-full bg-white [[data-full]_&]:h-full" data-pdf-frame />
          </FullScreenArea>
        ) : isDocx ? (
          <FullScreenArea label="Word document">
            {unreadable
              ? <p className="p-5 text-sm text-muted-foreground">This document could not be shown as text. Use Download original to open it.</p>
              : <div className="max-h-[78dvh] overflow-auto p-5 [[data-full]_&]:max-h-full sm:p-8" data-docx-text>
                  <p className="mb-4 text-xs text-muted-foreground">Shown as text: Word formatting, images and embedded objects are not reproduced.</p>
                  <div className="mx-auto max-w-3xl whitespace-pre-wrap break-words font-sans text-[15px] leading-7">{text}</div>
                </div>}
            {truncated && <p className="border-t border-card-border px-5 py-3 text-xs text-muted-foreground">Shortened to the first 200,000 characters. Download the original to read the rest.</p>}
          </FullScreenArea>
        ) : (
          <FullScreenArea label="C++ source">
            {!stay && !unreadable && <p className="border-b border-card-border px-5 py-3 text-sm text-muted-foreground" role="status" data-opening-editor>Opening this program in the editor…</p>}
            <pre className="max-h-[78dvh] overflow-auto p-5 font-mono text-sm leading-6 [[data-full]_&]:max-h-full" data-code-text>{unreadable ? "This file could not be read as text." : text}</pre>
          </FullScreenArea>
        )}
      </div>
    </main>
  );
}
