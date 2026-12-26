"use client";
// The teacher's files, with search and filters. The title opens the file.
import { FileCode2, FileText, FileType2, Pencil, Trash2 } from "lucide-react";
import type { ClassroomSummary } from "@/core/classrooms";
import { formatBytes, TEACHER_MATERIAL_TOPICS, type TeacherMaterialSummary } from "@/core/teacher-materials";
import { deleteTeacherMaterial } from "@/server/actions/teacher-materials";
import { LocalDate } from "@/ui/site/local-time";
import { SubmitButton } from "@/ui/site/submit-button";
import { confirmDangerButton, menuItem } from "@/ui/styles";
import { LibraryList, libraryActions, libraryCells, libraryRow, MoreMenu, ShareMenu, SharedWith, type Shares } from "../library-parts";

const topicLabels = new Map<string, string>(TEACHER_MATERIAL_TOPICS.map((topic) => [topic.value, topic.label]));

function FileIcon({ extension }: { extension: string }) {
  if (extension === "pdf") return <FileText size={20} aria-hidden />;
  if (extension === "docx") return <FileType2 size={20} aria-hidden />;
  return <FileCode2 size={20} aria-hidden />;
}

export function FileLibrary({ files, classrooms, shares }: { files: TeacherMaterialSummary[]; classrooms: ClassroomSummary[]; shares: Shares }) {
  const items = files.map((file) => ({
    ...file, text: `${file.file_name} ${file.description}`, topic: file.topic_slug, shared: Boolean(shares.get(file.id)?.size), changedAt: file.created_at,
  }));
  return <LibraryList items={items} noun="files" topics={TEACHER_MATERIAL_TOPICS}>{(file) => (
    <li key={file.id} className={libraryRow} data-teacher-material={file.id}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent max-sm:hidden"><FileIcon extension={file.file_extension} /></span>
        <div className="min-w-0">
          <h2 className="font-semibold"><a href={`/materials/${file.id}/preview`} className="break-words hover:text-accent hover:underline" data-open-material-preview>{file.title}</a></h2>
          <p className="mt-0.5 line-clamp-1 break-all text-xs text-muted-foreground">{file.file_name} · {formatBytes(file.size_bytes)}{file.description && ` · ${file.description}`}</p>
        </div>
      </div>
      <div className={libraryCells}>
        <span className="text-xs text-muted-foreground max-lg:empty:hidden">{file.topic_slug && (topicLabels.get(file.topic_slug) ?? file.topic_slug)}</span>
        <SharedWith itemId={file.id} classrooms={classrooms} shares={shares} />
        <span className="text-xs text-muted-foreground max-lg:hidden"><span className="sr-only">Added </span><LocalDate iso={file.created_at} /></span>
      </div>
      <div className={libraryActions}>
        <ShareMenu kind="material" itemId={file.id} title={file.title} classrooms={classrooms} shares={shares} />
        <MoreMenu title={file.title}>
          <a href={`/teacher/materials/${file.id}/edit`} className={menuItem} data-edit-material><Pencil size={15} aria-hidden /> Edit details</a>
          <details data-delete-material-confirm>
            <summary className={`${menuItem} text-danger`}><Trash2 size={15} aria-hidden /> Delete…</summary>
            <form action={deleteTeacherMaterial} className="px-3 pb-2 pt-1">
              <input type="hidden" name="materialId" value={file.id} />
              <p className="text-xs leading-5 text-muted-foreground">Permanently delete this file? Classrooms it was shared with lose it too.</p>
              <SubmitButton className={`${confirmDangerButton} mt-3`} pendingLabel="Deleting…" data-delete-material>Delete file</SubmitButton>
            </form>
          </details>
        </MoreMenu>
      </div>
    </li>
  )}</LibraryList>;
}
