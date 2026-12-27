"use client";
// A lesson's title, topic and summary. They fold away once written, so the code comes first.
import { ChevronDown } from "lucide-react";
import { TEACHER_LESSON_TOPICS, type TeacherLessonFieldErrors } from "@/core/teacher-lessons";
import { panel, validatedField } from "@/ui/styles";

export interface LessonDetailValues { title: string; summary: string; topic: string }

const label = "mb-1.5 block text-sm font-semibold";
const problem = (text?: string) => text && <p className="mt-1 text-xs text-danger" role="alert">{text}</p>;

export function LessonDetails({ values, onChange, open, onOpen, errors }: {
  values: LessonDetailValues; onChange: (change: Partial<LessonDetailValues>) => void;
  open: boolean; onOpen: (open: boolean) => void; errors: TeacherLessonFieldErrors;
}) {
  const topic = TEACHER_LESSON_TOPICS.find((t) => t.value === values.topic)?.label;
  return (
    <details open={open} onToggle={(e) => onOpen(e.currentTarget.open)} className={`${panel} group mb-4`} data-lesson-details>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-2xl px-5 py-2 text-sm hover:text-accent focus-visible:outline-2 focus-visible:outline-accent sm:px-6">
        <span className="font-semibold">Title, topic and summary</span>
        <span className="min-w-0 flex-1 truncate text-right text-muted-foreground group-open:invisible max-sm:invisible">{topic}{values.summary && ` · ${values.summary}`}</span>
        <ChevronDown size={16} aria-hidden className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 px-5 pb-5 sm:grid-cols-[minmax(0,1fr)_15rem] sm:px-6 sm:pb-6">
        <div>
          <label htmlFor="lesson-title" className={label}>Lesson title</label>
          <input id="lesson-title" maxLength={120} value={values.title} onChange={(e) => onChange({ title: e.target.value })}
            aria-invalid={Boolean(errors.title)} className={validatedField} placeholder="e.g. Insert a node into a linked list" />
          {problem(errors.title)}
        </div>
        <div>
          <label htmlFor="lesson-topic" className={label}>Topic</label>
          <select id="lesson-topic" value={values.topic} onChange={(e) => onChange({ topic: e.target.value })} aria-invalid={Boolean(errors.topic)} className={validatedField}>
            {TEACHER_LESSON_TOPICS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          {problem(errors.topic)}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="lesson-summary" className={label}>Short summary <span className="font-normal text-muted-foreground">(optional)</span></label>
          <textarea id="lesson-summary" rows={2} maxLength={500} value={values.summary} onChange={(e) => onChange({ summary: e.target.value })}
            aria-invalid={Boolean(errors.summary)} className={validatedField} placeholder="What will the student learn?" />
          {problem(errors.summary)}
        </div>
      </div>
    </details>
  );
}
