"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Trace } from "@/core/types";
import type { Lesson } from "@/core/learn";
import { runProgram } from "@/runtime";
import { recordLessonProgress } from "@/server/actions/lesson-progress";
import { PageFrame } from "@/ui/site/page-frame";
import { Visualizer } from "@/ui/visualizer/visualizer";

type SharedRecord = { id: string; title: string; summary: string; code: string; program_input: string; checkpoints: Lesson["checkpoints"]; shared_at: string };
type State = { kind: "running" } | { kind: "failed"; message: string } | { kind: "ready"; trace: Trace };

export function StudentSharedLesson({ lesson: record }: { lesson: SharedRecord }) {
  const router = useRouter();
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<State>({ kind: "running" });
  const lesson = useMemo<Lesson>(() => ({
    id: record.id, title: record.title, summary: record.summary,
    code: record.code, input: record.program_input, checkpoints: record.checkpoints,
  }), [record]);
  useEffect(() => {
    let active = true;
    runProgram(record.code, { input: record.program_input, fresh: retry > 0 })
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          if (result.error.kind !== "cancelled") setState({ kind: "failed", message: result.error.message });
          return;
        }
        setState({ kind: "ready", trace: result.trace });
      })
      .catch((error: unknown) => active && setState({ kind: "failed", message: error instanceof Error ? error.message : "The lesson could not be run." }));
    return () => { active = false; };
  }, [record, retry]);
  // The teacher sees who opened and who finished the lesson; losing one of these is no reason to stop it.
  const note = useCallback((finished: boolean) => { recordLessonProgress(record.id, finished).catch(() => undefined); }, [record.id]);
  const shown = state.kind === "ready";
  useEffect(() => { if (shown) note(false); }, [shown, note]);
  const onFinished = useCallback(() => note(true), [note]);
  if (state.kind === "running") return <PageFrame current="learn"><div className="mx-auto flex min-h-[55vh] items-center justify-center px-5 text-center" role="status">Loading shared lesson…</div></PageFrame>;
  if (state.kind === "failed") return <PageFrame current="learn"><section className="mx-auto max-w-xl px-5 py-16"><h1 className="text-2xl font-bold">Lesson could not run</h1><p className="mt-3 text-sm text-danger" role="alert">{state.message}</p><button className="mt-5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent" onClick={() => setRetry((n) => n + 1)}>Try again</button><a className="ml-3 text-sm text-accent" href="/classroom">Back to classroom</a></section></PageFrame>;
  const banner = <section className="border-b border-card-border bg-card px-5 py-3"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-accent">Shared classroom lesson</p><h1 className="font-bold">{record.title}</h1><p className="text-xs text-muted-foreground">{record.summary}</p></div><a href="/classroom" className="text-sm font-semibold text-accent hover:underline">Back to classroom</a></div></section>;
  return <Visualizer trace={state.trace} lesson={lesson.checkpoints.length ? lesson : undefined} lessonFromStart onFinished={onFinished} current="learn" backLabel="Classroom" onBack={() => router.push("/classroom")} banner={banner} />;
}
