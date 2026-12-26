"use client";
// The teacher's lessons, with search and filters. The title opens the editor.
import { Copy, Eye, Pencil, Trash2 } from "lucide-react";
import type { ClassroomSummary } from "@/core/classrooms";
import { TEACHER_LESSON_TOPICS, type TeacherLessonSummary } from "@/core/teacher-lessons";
import { deleteTeacherLesson, duplicateTeacherLesson } from "@/server/actions/teacher-lessons";
import { LocalDate } from "@/ui/site/local-time";
import { SubmitButton } from "@/ui/site/submit-button";
import { confirmDangerButton, menuItem } from "@/ui/styles";
import { LibraryList, libraryActions, libraryCells, libraryRow, MoreMenu, ShareMenu, SharedWith, type Shares } from "../library-parts";

const topicLabels = new Map<string, string>(TEACHER_LESSON_TOPICS.map((topic) => [topic.value, topic.label]));

export function LessonLibrary({ lessons, classrooms, shares }: { lessons: TeacherLessonSummary[]; classrooms: ClassroomSummary[]; shares: Shares }) {
  const items = lessons.map((lesson) => ({
    ...lesson, text: `${lesson.summary} ${topicLabels.get(lesson.topic) ?? ""}`, shared: Boolean(shares.get(lesson.id)?.size), changedAt: lesson.updated_at,
  }));
  return <LibraryList items={items} noun="lessons" topics={TEACHER_LESSON_TOPICS}>{(lesson) => {
    const edit = `/teacher/lessons/${lesson.id}/edit`;
    const id = <input type="hidden" name="lessonId" value={lesson.id} />;
    return <li key={lesson.id} className={libraryRow} data-teacher-lesson={lesson.id}>
      <div className="min-w-0">
        <h2 className="font-semibold"><a href={edit} className="break-words hover:text-accent hover:underline" data-edit-lesson>{lesson.title}</a></h2>
        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{lesson.checkpoints} checkpoint{lesson.checkpoints === 1 ? "" : "s"}{lesson.summary && ` · ${lesson.summary}`}</p>
      </div>
      <div className={libraryCells}>
        <span className="text-xs text-muted-foreground">{topicLabels.get(lesson.topic) ?? lesson.topic}</span>
        <SharedWith itemId={lesson.id} classrooms={classrooms} shares={shares} />
        <span className="text-xs text-muted-foreground max-lg:hidden"><span className="sr-only">Updated </span><LocalDate iso={lesson.updated_at} /></span>
      </div>
      <div className={libraryActions}>
        <ShareMenu kind="lesson" itemId={lesson.id} title={lesson.title} classrooms={classrooms} shares={shares} />
        <MoreMenu title={lesson.title}>
          <a href={edit} className={menuItem}><Pencil size={15} aria-hidden /> Edit</a>
          <a href={`/teacher/lessons/${lesson.id}/preview`} className={menuItem} data-preview-lesson-link><Eye size={15} aria-hidden /> Preview</a>
          <form action={duplicateTeacherLesson}>{id}<SubmitButton className={menuItem} pendingLabel="Copying…" data-duplicate-lesson><Copy size={15} aria-hidden /> Duplicate</SubmitButton></form>
          <details data-delete-lesson={lesson.id}>
            <summary className={`${menuItem} text-danger`}><Trash2 size={15} aria-hidden /> Delete…</summary>
            <form action={deleteTeacherLesson} className="px-3 pb-2 pt-1">
              {id}
              <p className="text-xs leading-5 text-muted-foreground">Permanently delete this lesson? Classrooms it was shared with lose it too. This cannot be undone.</p>
              <SubmitButton className={`${confirmDangerButton} mt-3`} pendingLabel="Deleting…">Delete lesson</SubmitButton>
            </form>
          </details>
        </MoreMenu>
      </div>
    </li>;
  }}</LibraryList>;
}
