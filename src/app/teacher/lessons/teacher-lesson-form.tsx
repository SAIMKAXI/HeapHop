"use client";
// The lesson editor: the program on the left, the chosen checkpoint on the right. Everything
// typed is kept here, so a refused save loses nothing.
import { Eye } from "lucide-react";
import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { checkCheckpoint, checkpointRows, followCode, inRunOrder, newCheckpoint, type CheckpointRow } from "@/core/teacher-checkpoints";
import type { TeacherLessonFormState, TeacherLessonRecord } from "@/core/teacher-lessons";
import type { TraceModel } from "@/core/trace";
import { createTeacherLesson, updateTeacherLesson } from "@/server/actions/teacher-lessons";
import { Banner } from "@/ui/auth/form-bits";
import { useUnsavedWarning } from "@/ui/site/use-unsaved-warning";
import { primaryButton, secondaryButton } from "@/ui/styles";
import { TeacherShell } from "@/ui/teacher/teacher-shell";
import { CheckpointPanel } from "./checkpoint-panel";
import { LessonCode } from "./lesson-code";
import { LessonDetails } from "./lesson-details";
import { useLessonCheck } from "./use-lesson-check";

const STARTER = "#include <iostream>\nusing namespace std;\n\nint main() {\n    // Write your lesson program here\n    return 0;\n}\n";
const MISSING_TEXT = "Write what the student reads here, or remove this checkpoint.";

export function TeacherLessonForm({ lesson, sharedWith = [] }: { lesson?: TeacherLessonRecord; /** The names of the classrooms that can open it. */ sharedWith?: string[] }) {
  const [state, save, pending] = useActionState<TeacherLessonFormState, FormData>(lesson ? updateTeacherLesson : createTeacherLesson, {});
  const [edited, setEdited] = useState(false);
  useUnsavedWarning(edited && !pending);
  const [details, setDetails] = useState({ title: lesson?.title ?? "", summary: lesson?.summary ?? "", topic: lesson?.topic ?? "lists" as string });
  const [detailsOpen, setDetailsOpen] = useState(!lesson);
  const [code, setCode] = useState(lesson?.code ?? STARTER);
  const [input, setInput] = useState(lesson?.program_input ?? "");
  const [rows, setRows] = useState<CheckpointRow[]>(() => checkpointRows(lesson?.checkpoints ?? []));
  const [selectedId, setSelectedId] = useState<number | null>(rows[0]?.id ?? null);
  const [missingText, setMissingText] = useState(false);
  const caretLine = useRef(0);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // The students' order is the order of the run, so the teacher never has to sort.
  const sortRows = (model: TraceModel) => {
    const sorted = inRunOrder(rows, model);
    if (sorted === rows) return;
    setRows(sorted);
    setEdited(true);
  };
  const run = useLessonCheck(code, input, sortRows);
  const checks = useMemo(() => new Map(run.model ? rows.map((row) => [row.id, checkCheckpoint(row, run.model!)]) : []), [rows, run.model]);
  const selected = rows.find((row) => row.id === selectedId);

  const change = (next: CheckpointRow[]) => { setRows(run.model ? inRunOrder(next, run.model) : next); setEdited(true); };
  const focusText = () => requestAnimationFrame(() => textRef.current?.focus());
  const select = (id: number) => { setSelectedId(id); setMissingText(false); };
  const addAt = (line: number) => {
    const row = newCheckpoint(rows, line);
    if (!row) return;
    change([...rows, row]);
    select(row.id);
    focusText();
  };
  const pickLine = (line: number) => {
    const here = rows.filter((row) => Number(row.line) === line);
    if (!here.length) return addAt(line);
    select(here[(here.findIndex((row) => row.id === selectedId) + 1) % here.length].id); // a second click shows the line's next one
    requestAnimationFrame(() => textRef.current?.closest("section")?.scrollIntoView({ block: "nearest" }));
  };
  const addAtCaret = () => {
    const lines = code.split("\n");
    const main = lines.findIndex((text) => /\bmain\s*\(/.test(text)) + 2;
    addAt(Math.min(caretLine.current || (selected ? Number(selected.line) : main), lines.length));
  };
  const remove = () => {
    const index = rows.findIndex((row) => row.id === selectedId);
    const left = rows.filter((row) => row.id !== selectedId);
    change(left);
    setSelectedId((left[index] ?? left[index - 1])?.id ?? null);
    setMissingText(false);
  };

  const submit = (then?: "preview") => {
    const unwritten = rows.find((row) => !row.text.trim());
    setMissingText(Boolean(unwritten));
    if (unwritten) {
      setSelectedId(unwritten.id);
      return focusText();
    }
    const form = new FormData();
    if (lesson) form.set("lessonId", lesson.id);
    if (then) form.set("then", then);
    for (const [name, value] of Object.entries({ ...details, code, programInput: input })) form.set(name, value);
    for (const row of rows) {
      form.append("checkpointLine", row.line);
      form.append("checkpointOccurrence", row.occurrence);
      form.append("checkpointTitle", row.title);
      form.append("checkpointText", row.text);
      form.append("checkpointPredict", row.predict);
    }
    startTransition(() => save(form));
  };

  const shared = sharedWith.length > 0;
  const errors = state.fields ?? {};
  const wait = "disabled:cursor-wait disabled:opacity-50";
  return (
    <TeacherShell current="lessons" data-teacher-lesson-editor>
      {/* Save stays in sight however long the program is. */}
      <div className="raised sticky top-2 z-20 -mt-4 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-card-border bg-card py-2 pl-4 pr-2">
        <a href="/teacher/lessons" className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-accent" data-back-to-lessons>← Lessons</a>
        <div className="flex items-center gap-2">
          {edited && !pending && <span className="mr-1 text-sm text-muted-foreground max-sm:sr-only" data-unsaved>Unsaved changes</span>}
          {/* The preview runs the saved lesson, so edits are saved on the way there. */}
          {lesson && !edited
            ? <a href={`/teacher/lessons/${lesson.id}/preview`} data-preview-lesson className={`${secondaryButton} gap-2`}><Eye size={16} aria-hidden /> Preview</a>
            : <button type="button" data-preview-lesson disabled={pending} onClick={() => submit("preview")} className={`${secondaryButton} ${wait} gap-2`}><Eye size={16} aria-hidden /> <span><span className="max-sm:sr-only">Save and </span><span className="max-sm:capitalize">preview</span></span></button>}
          <button type="button" data-save-lesson disabled={pending} onClick={() => submit()} className={`${primaryButton} ${wait}`}>{pending ? "Saving…" : shared ? "Save for students" : "Save"}</button>
        </div>
      </div>

      <header className="mb-5">
        <h1 className="break-words text-3xl font-bold tracking-tight">{details.title.trim() || (lesson ? "Untitled lesson" : "New lesson")}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground" data-lesson-audience>
          {shared ? <>Students in <span className="font-semibold text-foreground">{sharedWith.join(", ")}</span> can open this lesson. They see your changes as soon as you save.</>
            : "Private to you until you share it with a classroom."}
        </p>
      </header>
      {state.error && <Banner kind="error">{state.error}</Banner>}

      <LessonDetails values={details} onChange={(part) => { setDetails({ ...details, ...part }); setEdited(true); }} errors={errors}
        open={detailsOpen || Boolean(errors.title || errors.topic || errors.summary)} onOpen={setDetailsOpen} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <LessonCode code={code} rows={rows} checks={checks} selected={selected} run={run} errors={errors} input={input}
          onCode={(next) => { setRows(followCode(rows, code, next)); setCode(next); setEdited(true); }}
          onInput={(next) => { setInput(next); setEdited(true); }}
          onPickLine={pickLine} onCaretLine={(line) => { caretLine.current = line; }} />
        <CheckpointPanel rows={rows} selected={selected} check={selected && checks.get(selected.id)} textRef={textRef}
          error={missingText ? MISSING_TEXT : errors.checkpoints}
          onSelect={select} onChange={(part) => change(rows.map((row) => (row.id === selectedId ? { ...row, ...part } : row)))} onAdd={addAtCaret} onRemove={remove} />
      </div>
    </TeacherShell>
  );
}
