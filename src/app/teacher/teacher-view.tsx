// The teacher workspace: a summary row (lessons, files and space used, classrooms, requests to
// review), then the lesson drafts and the file library, each item with icon actions.
import Link from "next/link";
import {
  BookOpen, Eye, FileCode2, FileText, FileType2, HardDrive, Inbox, Lock, Pencil, Plus, Share2, Trash2, Upload, Users,
} from "lucide-react";
import { InPlaceNotices } from "@/app/_parts/in-place";
import { AppHeader } from "@/ui/site/app-header";
import { LocalDate } from "@/ui/site/local-time";
import { Popover } from "@/ui/site/popover";
import { Banner } from "@/ui/auth/form-bits";
import { TeacherNav } from "@/ui/teacher/teacher-nav";
import { TEACHER_LESSON_TOPICS, type TeacherLessonRecord } from "@/core/teacher-lessons";
import { formatBytes, TEACHER_STORAGE_QUOTA_BYTES, type TeacherMaterialRecord } from "@/core/teacher-materials";
import { MAX_CLASSROOMS, pendingRequestCount, type ClassroomSummary } from "@/core/classrooms";
import { deleteTeacherLesson } from "@/server/actions/teacher-lessons";
import { deleteTeacherMaterial } from "@/server/actions/teacher-materials";
import { card, confirmDangerButton, dangerButton, panel, primaryButton, smallButton } from "@/ui/styles";
import { ShareToggle } from "./share-toggle";

const iconButton = `${smallButton} gap-1.5 focus-visible:outline-2 focus-visible:outline-accent`;
const deleteButton = `${dangerButton} gap-1.5`;
// A lesson or file: its buttons sit beside the text, or under it on a phone. The delete box opens
// from the row of buttons on a phone, where one hung from its own button would leave the screen.
const itemRow = "flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between";
const itemActions = "relative flex flex-wrap items-center gap-2 sm:static";
const floating = "absolute left-0 z-10 mt-2 rounded-xl border-2 bg-card p-3 shadow-xl sm:left-auto sm:right-0";
const deleteBox = `${floating} w-64 border-danger/40`;
const topicLabels = new Map(TEACHER_LESSON_TOPICS.map((topic) => [topic.value, topic.label]));

function FileIcon({ extension }: { extension: string }) {
  if (extension === "pdf") return <FileText size={20} aria-hidden />;
  if (extension === "docx") return <FileType2 size={20} aria-hidden />;
  return <FileCode2 size={20} aria-hidden />;
}

function Stat({ href, Icon, value, label, note }: { href: string; Icon: typeof BookOpen; value: string; label: string; note?: string }) {
  return (
    <a href={href} className={`${panel} flex items-center gap-2.5 p-3 transition-colors hover:border-accent sm:gap-3 sm:p-4`} data-workspace-stat={label}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent sm:size-11"><Icon size={20} aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-lg font-bold leading-tight sm:text-xl">{value}</span>
        <span className="block text-xs text-muted-foreground">{label}{note && <> · {note}</>}</span>
      </span>
    </a>
  );
}

type Shares = { itemId: string; classrooms: ClassroomSummary[]; shares: Map<string, Set<string>> };

function SharedWith({ itemId, classrooms, shares, unshared }: Shares & { unshared: string }) {
  const names = classrooms.filter((c) => shares.get(itemId)?.has(c.classroom_id)).map((c) => c.name);
  return <span className="rounded-2xl border border-card-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground" data-shared-with>{names.length ? `Shared with ${names.join(", ")}` : unshared}</span>;
}

/** The Share button of a lesson or file: a list of the classrooms, each with its own switch. */
function ShareMenu({ kind, itemId, title, classrooms, shares }: Shares & { kind: "lesson" | "material"; title: string }) {
  const active = classrooms.filter((c) => !c.archived_at);
  return (
    <Popover className="sm:relative" data-share-menu={itemId}>
      <summary className={iconButton + " cursor-pointer list-none"} aria-label={`Share ${title}`}><Share2 size={14} aria-hidden /> Share</summary>
      <div className={`${floating} w-80 max-w-[calc(100vw-5rem)] border-card-border`}>
        {active.length === 0 ? <p className="text-sm">You have no active classrooms. <Link href="/teacher/classroom" className="font-semibold text-accent hover:underline">Open Classrooms</Link></p> : (
          <ul className="divide-y divide-card-border">{active.map((c) => {
            const shared = shares.get(itemId)?.has(c.classroom_id) ?? false;
            return <li key={c.classroom_id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-share-classroom={c.classroom_id}>
              <span className="min-w-0 flex-1 text-sm"><span className="block break-words font-semibold">{c.name}</span>
                <span className="text-xs text-muted-foreground">{shared ? "Shared" : "Not shared"}</span></span>
              <ShareToggle kind={kind} itemId={itemId} classroomId={c.classroom_id} classroomName={c.name} shared={shared} />
            </li>;
          })}</ul>
        )}
      </div>
    </Popover>
  );
}

export function TeacherView({
  fullName, lessons, materials, classrooms, shares, notice, error,
}: {
  fullName: string;
  lessons: TeacherLessonRecord[];
  materials: TeacherMaterialRecord[];
  classrooms: ClassroomSummary[];
  /** Item id -> the classrooms it is shared with. */
  shares: Map<string, Set<string>>;
  notice?: string;
  error?: string;
}) {
  const firstName = fullName.trim().split(/\s+/)[0] || "Teacher";
  const pendingCount = pendingRequestCount(classrooms);
  const used = materials.reduce((sum, m) => sum + m.size_bytes, 0);

  return (
    <InPlaceNotices><div className="flex min-h-dvh flex-col bg-background" data-teacher-workspace>
      <AppHeader current="teacher" />
      <TeacherNav current="workspace" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-10">
        <header className="mb-6">
          <h1 className="text-3xl font-bold tracking-tight">Welcome, {firstName}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><Lock size={14} aria-hidden /> Everything here is private until you share it with a classroom.</p>
        </header>

        {notice && <Banner kind="ok">{notice}</Banner>}
        {error && <Banner kind="error">{error}</Banner>}

        <section className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4" aria-label="Summary">
          <Stat href="#lessons" Icon={BookOpen} value={String(lessons.length)} label={lessons.length === 1 ? "lesson" : "lessons"} />
          <Stat href="#materials" Icon={HardDrive} value={formatBytes(used)} label="files" note={`of ${formatBytes(TEACHER_STORAGE_QUOTA_BYTES)}`} />
          <Stat href="/teacher/classroom" Icon={Users} value={`${classrooms.length} / ${MAX_CLASSROOMS}`} label="classrooms" />
          <Stat href="/teacher/classroom" Icon={Inbox} value={String(pendingCount)} label={pendingCount === 1 ? "join request to review" : "join requests to review"} />
        </section>

        <section id="lessons" className={card} data-my-lessons>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold"><BookOpen size={20} className="text-accent" aria-hidden /> My lessons</h2>
            <a href="/teacher/lessons/new" data-new-lesson className={`${primaryButton} gap-2`}>
              <Plus size={16} aria-hidden /> New lesson
            </a>
          </div>
          {lessons.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-card-border px-4 py-8 text-center">
              <FileCode2 size={24} className="mx-auto text-muted-foreground" aria-hidden />
              <p className="mt-3 font-semibold">No lessons yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Write a C++ program and add checkpoints that explain it step by step.</p>
              <a href="/teacher/lessons/new" className={iconButton + " mt-4"} data-empty-create><Plus size={14} aria-hidden /> Create your first lesson</a>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-card-border" data-teacher-lesson-list>
              {lessons.map((lesson) => (
                <li key={lesson.id} data-teacher-lesson={lesson.id} className={itemRow}>
                  <div className="min-w-0 sm:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{lesson.title}</h3>
                      <SharedWith itemId={lesson.id} classrooms={classrooms} shares={shares} unshared="Private draft" />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{topicLabels.get(lesson.topic) ?? lesson.topic} · {lesson.checkpoints.length} checkpoint{lesson.checkpoints.length === 1 ? "" : "s"} · Updated <LocalDate iso={lesson.updated_at} /></p>
                    {lesson.summary && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{lesson.summary}</p>}
                  </div>
                  <div className={itemActions}>
                    <a href={`/teacher/lessons/${lesson.id}/preview`} className={iconButton} data-preview-lesson-link><Eye size={14} aria-hidden /> Preview</a>
                    <a href={`/teacher/lessons/${lesson.id}/edit`} className={iconButton} data-edit-lesson><Pencil size={14} aria-hidden /> Edit</a>
                    <ShareMenu kind="lesson" itemId={lesson.id} title={lesson.title} classrooms={classrooms} shares={shares} />
                    <Popover className="sm:relative" data-delete-lesson={lesson.id}>
                      <summary className={deleteButton + " cursor-pointer list-none"}><Trash2 size={14} aria-hidden /> Delete</summary>
                      <form action={deleteTeacherLesson} className={deleteBox}>
                        <input type="hidden" name="lessonId" value={lesson.id} />
                        <p className="text-xs leading-5 text-muted-foreground">Permanently delete this lesson? Classrooms it was shared with lose it too. This cannot be undone.</p>
                        <button type="submit" className={`${confirmDangerButton} mt-3`}>Delete lesson</button>
                      </form>
                    </Popover>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="materials" className={card + " mt-4"} data-my-materials>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold"><FileText size={20} className="text-accent" aria-hidden /> My files</h2>
            <a href="/teacher/materials/new" className={`${primaryButton} gap-2`} data-upload-material>
              <Upload size={16} aria-hidden /> Upload file
            </a>
          </div>
          {materials.length === 0 ? (
            <p className="mt-5 rounded-xl border border-dashed border-card-border px-4 py-7 text-center text-sm text-muted-foreground">No files yet. Upload PDFs, Word documents or C++ files (up to 10 MiB each).</p>
          ) : (
            <ul className="mt-4 divide-y divide-card-border">
              {materials.map((material) => (
                <li key={material.id} className={itemRow} data-teacher-material={material.id}>
                  <div className="flex min-w-0 items-start gap-3 sm:flex-1">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent"><FileIcon extension={material.file_extension} /></span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{material.title}</h3>
                        <SharedWith itemId={material.id} classrooms={classrooms} shares={shares} unshared="Private" />
                      </div>
                      <p className="mt-0.5 break-all text-xs text-muted-foreground">{material.file_name} · {formatBytes(material.size_bytes)}</p>
                      {material.description && <p className="mt-1 text-sm text-muted-foreground">{material.description}</p>}
                    </div>
                  </div>
                  <div className={itemActions}>
                    <a href={`/materials/${material.id}/preview`} className={iconButton} data-open-material-preview><Eye size={14} aria-hidden /> Open</a>
                    <a href={`/teacher/materials/${material.id}/edit`} className={iconButton} data-edit-material><Pencil size={14} aria-hidden /> Edit</a>
                    <ShareMenu kind="material" itemId={material.id} title={material.title} classrooms={classrooms} shares={shares} />
                    <Popover className="sm:relative" data-delete-material-confirm>
                      <summary className={deleteButton + " cursor-pointer list-none"}><Trash2 size={14} aria-hidden /> Delete</summary>
                      <form action={deleteTeacherMaterial} className={deleteBox}>
                        <input type="hidden" name="materialId" value={material.id} />
                        <p className="text-xs leading-5 text-muted-foreground">Permanently delete this file? Classrooms it was shared with lose it too.</p>
                        <button type="submit" className={`${confirmDangerButton} mt-3`} data-delete-material>Delete file</button>
                      </form>
                    </Popover>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div></InPlaceNotices>
  );
}
