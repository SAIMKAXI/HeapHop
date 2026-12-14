"use client";

import { useActionState } from "react";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { TEACHER_LESSON_TOPICS, type TeacherLessonCheckpointDraft, type TeacherLessonFormState, type TeacherLessonRecord } from "@/core/teacher-lessons";
import { TeacherCheckpointEditor } from "./teacher-checkpoint-editor";
import { createTeacherLesson, updateTeacherLesson } from "@/server/actions/teacher-lessons";
import { TeacherNav } from "@/ui/teacher/teacher-nav";

const fieldClass = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-accent aria-invalid:border-danger";
const labelClass = "mb-1.5 block text-sm font-semibold";

export function TeacherLessonForm({ lesson }: { lesson?: TeacherLessonRecord }) {
  const actionFn = lesson ? updateTeacherLesson : createTeacherLesson;
  const [state, action, pending] = useActionState<TeacherLessonFormState, FormData>(actionFn, {});
  const values = state.values;
  const checkpointValues: TeacherLessonCheckpointDraft[] = values?.checkpoints ?? (lesson?.checkpoints ?? []).map((checkpoint) => ({
    line: String(checkpoint.line ?? ""),
    occurrence: String(checkpoint.occurrence ?? 1),
    title: checkpoint.title ?? "",
    text: checkpoint.text,
    predict: checkpoint.predict ?? "",
  }));

  return (
    <div className="flex min-h-dvh flex-col bg-background" data-teacher-lesson-editor>
      <AppHeader />
      <TeacherNav current={lesson ? undefined : "lesson"} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:py-12">
        <a href="/teacher" className="text-sm font-medium text-muted-foreground hover:text-accent" data-back-to-lessons>← My Lessons</a>
        <header className="mt-5 mb-7">
          <p className="text-sm font-semibold tracking-wide text-accent">PRIVATE LESSON DRAFT</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">{lesson ? "Edit lesson draft" : "Create a lesson draft"}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Drafts are private to your teacher account. They are not added to the student Learn library or shared with another teacher.
          </p>
        </header>

        <section className="rounded-2xl border-2 border-card-border bg-card p-5 sm:p-7">
          {state.error && <Banner kind="error">{state.error}</Banner>}
          <form action={action} className="space-y-5">
            {lesson && <input type="hidden" name="lessonId" value={lesson.id} />}
            <div>
              <label htmlFor="lesson-title" className={labelClass}>Lesson title</label>
              <input id="lesson-title" name="title" required minLength={2} maxLength={120} defaultValue={values?.title ?? lesson?.title ?? ""}
                aria-invalid={Boolean(state.fields?.title)} className={fieldClass} placeholder="e.g. Insert a node into a linked list" />
              {state.fields?.title && <p className="mt-1 text-xs text-danger">{state.fields.title}</p>}
            </div>
            <div>
              <label htmlFor="lesson-summary" className={labelClass}>Short summary <span className="font-normal text-muted-foreground">(optional)</span></label>
              <textarea id="lesson-summary" name="summary" rows={2} maxLength={500} defaultValue={values?.summary ?? lesson?.summary ?? ""}
                aria-invalid={Boolean(state.fields?.summary)} className={fieldClass} placeholder="What will the student learn?" />
              {state.fields?.summary && <p className="mt-1 text-xs text-danger">{state.fields.summary}</p>}
            </div>
            <div>
              <label htmlFor="lesson-topic" className={labelClass}>Topic</label>
              <select id="lesson-topic" name="topic" required defaultValue={values?.topic ?? lesson?.topic ?? "lists"}
                aria-invalid={Boolean(state.fields?.topic)} className={fieldClass}>
                {TEACHER_LESSON_TOPICS.map((topic) => <option key={topic.value} value={topic.value}>{topic.label}</option>)}
              </select>
              {state.fields?.topic && <p className="mt-1 text-xs text-danger">{state.fields.topic}</p>}
            </div>
            <div>
              <label htmlFor="lesson-code" className={labelClass}>C++ program</label>
              <textarea id="lesson-code" name="code" required rows={15} maxLength={20000} spellCheck={false} autoCapitalize="off" autoCorrect="off"
                defaultValue={values?.code ?? lesson?.code ?? "#include <iostream>\nusing namespace std;\n\nint main() {\n    // Write your lesson program here\n    return 0;\n}\n"}
                aria-invalid={Boolean(state.fields?.code)} className={`${fieldClass} min-h-72 resize-y font-mono text-xs leading-6`} />
              <p className="mt-1 text-xs text-muted-foreground">Up to 20,000 characters. Checkpoint lines use 1-based line numbers from this program.</p>
              {state.fields?.code && <p className="mt-1 text-xs text-danger">{state.fields.code}</p>}
            </div>
            <TeacherCheckpointEditor key={JSON.stringify(checkpointValues)} initial={checkpointValues} error={state.fields?.checkpoints} />
            <div>
              <label htmlFor="lesson-input" className={labelClass}>Program input <span className="font-normal text-muted-foreground">(optional)</span></label>
              <textarea id="lesson-input" name="programInput" rows={3} maxLength={5000} spellCheck={false}
                defaultValue={values?.programInput ?? lesson?.program_input ?? ""} aria-invalid={Boolean(state.fields?.programInput)}
                className={`${fieldClass} resize-y font-mono text-xs`} placeholder="Input that the program reads from cin" />
              {state.fields?.programInput && <p className="mt-1 text-xs text-danger">{state.fields.programInput}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-card-border pt-5">
              <button type="submit" data-save-lesson disabled={pending}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:cursor-wait disabled:opacity-50">
                {pending ? "Saving…" : "Save private draft"}
              </button>
              {lesson && <a href={"/teacher/lessons/" + lesson.id + "/preview"} data-preview-lesson className="inline-flex min-h-11 items-center rounded-full border border-accent/40 px-5 py-2 text-sm font-semibold text-accent hover:border-accent">Preview draft</a>}
              <a href="/teacher" className="inline-flex min-h-11 items-center rounded-full border border-card-border px-5 py-2 text-sm font-semibold hover:border-accent">Cancel</a>
              <span className="text-xs text-muted-foreground">Only you can view, edit or delete this draft.</span>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
