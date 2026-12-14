"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Trace } from "@/core/types";
import type { Lesson } from "@/core/learn";
import { type TeacherLessonPreviewReport, type TeacherLessonRecord } from "@/core/teacher-lessons";
import { inspectTeacherLessonPreview } from "@/core/teacher-lesson-preview";
import { runProgram } from "@/runtime";
import { PageFrame } from "@/ui/site/page-frame";
import { Visualizer } from "@/ui/visualizer/visualizer";

type PreviewState =
  | { kind: "running" }
  | { kind: "failed"; message: string }
  | { kind: "finished"; trace: Trace; report: TeacherLessonPreviewReport };

const button = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:cursor-wait disabled:opacity-50";
const secondary = "inline-flex min-h-10 items-center justify-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent";

export function TeacherLessonPreview({ lesson: record }: { lesson: TeacherLessonRecord }) {
  const router = useRouter();
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<PreviewState>({ kind: "running" });
  const previewLesson = useMemo<Lesson>(() => ({
    id: record.id,
    title: record.title,
    summary: record.summary,
    code: record.code,
    input: record.program_input,
    checkpoints: record.checkpoints,
  }), [record.id, record.title, record.summary, record.code, record.program_input, record.checkpoints]);

  const editHref = "/teacher/lessons/" + record.id + "/edit";
  const rerun = () => {
    setState({ kind: "running" });
    setRetry((n) => n + 1);
  };

  useEffect(() => {
    let active = true;

    runProgram(record.code, { input: record.program_input, fresh: retry > 0 })
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          if (result.error.kind === "cancelled") return;
          setState({ kind: "failed", message: result.error.message });
          return;
        }
        setState({
          kind: "finished",
          trace: result.trace,
          report: inspectTeacherLessonPreview(record, result.trace),
        });
      })
      .catch((error: unknown) => {
        if (active) setState({ kind: "failed", message: error instanceof Error ? error.message : "HeapHop could not run this draft." });
      });

    return () => { active = false; };
  }, [record, retry]);

  if (state.kind === "running") {
    return (
      <PageFrame current="learn">
        <div className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center gap-4 px-5 text-center" role="status" data-teacher-preview-loading>
          <span className="h-7 w-7 animate-spin rounded-full border-2 border-accent/30 border-t-accent" aria-hidden />
          <h1 className="text-xl font-bold">Running your lesson preview</h1>
          <p className="text-sm text-muted-foreground">HeapHop is executing the saved C++ program and checking each guided checkpoint against the trace.</p>
        </div>
      </PageFrame>
    );
  }

  if (state.kind === "failed") {
    return (
      <PageFrame current="learn">
        <section className="mx-auto max-w-2xl px-5 py-16" data-teacher-preview-failed>
          <p className="text-xs font-bold uppercase tracking-widest text-accent">Teacher preview</p>
          <h1 className="mt-2 text-2xl font-bold">The program could not be previewed</h1>
          <p className="mt-3 rounded-xl border border-danger/30 bg-danger-dim p-4 text-sm leading-6 text-danger" role="alert" data-preview-run-error>{state.message}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className={button} onClick={rerun}>Run again</button>
            <a href={editHref} className={secondary} data-preview-edit>Back to editing</a>
          </div>
        </section>
      </PageFrame>
    );
  }

  const { report, trace } = state;
  const statusLabel = report.ready ? "Preview passed" : "Needs changes";
  const banner = (
    <section className="border-b-2 border-card-border bg-card" data-teacher-preview-report>
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-accent">Private teacher preview</p>
            <h1 className="mt-1 text-lg font-bold">{record.title}</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {report.steps} trace steps · {report.placedCheckpoints}/{report.totalCheckpoints} checkpoints placed · {report.traceStatus === "completed" ? "program completed" : report.traceStatus === "error" ? "runtime error" : "trace truncated"}
            </p>
          </div>
          <span
            data-teacher-preview-status={report.ready ? "ready" : "needs-changes"}
            className={report.ready ? "rounded-full border border-success/30 bg-success-dim px-3 py-1.5 text-xs font-semibold text-success" : "rounded-full border border-danger/30 bg-danger-dim px-3 py-1.5 text-xs font-semibold text-danger"}
          >
            {statusLabel}
          </span>
        </div>

        {report.problems.length > 0 && (
          <div className="rounded-xl border border-danger/30 bg-danger-dim p-3" data-preview-problems>
            <h2 className="text-sm font-semibold text-danger">Fix these issues before using this as a guided lesson</h2>
            <ul className="mt-2 space-y-1 pl-5 text-xs leading-5 text-danger">
              {report.problems.map((problem, index) => <li key={index} className="list-disc">{problem}</li>)}
            </ul>
          </div>
        )}
        {report.warnings.length > 0 && (
          <div className="rounded-xl border border-warning/30 bg-warning-dim p-3" data-preview-warnings>
            <h2 className="text-sm font-semibold text-warning">Suggestions</h2>
            <ul className="mt-2 space-y-1 pl-5 text-xs leading-5 text-warning">
              {report.warnings.map((warning, index) => <li key={index} className="list-disc">{warning}</li>)}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={rerun}>Run preview again</button>
          <a href={editHref} className={secondary} data-preview-edit>Back to editing</a>
        </div>
      </div>
    </section>
  );

  return (
    <Visualizer
      trace={trace}
      lesson={previewLesson.checkpoints.length > 0 ? previewLesson : undefined}
      lessonFromStart
      current="learn"
      backLabel="Edit draft"
      onBack={() => router.push(editHref)}
      banner={banner}
    />
  );
}
