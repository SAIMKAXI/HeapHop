"use client";
// Runs the program a teacher is writing, a moment after they stop typing, so problems show
// before the lesson is saved. It runs in the browser's Worker, like the student's own runs.
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { TraceModel } from "@/core/trace";
import type { RunResult } from "@/core/types";

const PAUSE_MS = 700;

export interface LessonRun {
  /** The finished run; undefined while the program is being checked or could not run. */
  model?: TraceModel;
  /** Why the program does not run to its end. */
  problem: string;
  checking: boolean;
}

export function useLessonCheck(code: string, input: string, onRun: (model: TraceModel) => void): LessonRun {
  const [last, setLast] = useState<{ code: string; input: string; result: RunResult } | null>(null);
  const finished = useEffectEvent((result: RunResult) => {
    setLast({ code, input, result });
    if (result.ok) onRun(new TraceModel(result.trace));
  });
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const { runProgram } = await import("@/runtime");
      if (!current) return;
      const result = await runProgram(code, { input });
      if (current) finished(result);
    }, PAUSE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [code, input]);

  return useMemo(() => {
    if (last?.code !== code || last.input !== input) return { checking: true, problem: "" };
    const { result } = last;
    if (!result.ok) {
      const { line, message } = result.error;
      return { checking: false, problem: line && !/\bline \d/i.test(message) ? `Line ${line}: ${message}` : message };
    }
    const { status, notice } = result.trace;
    const problem = status === "completed" ? "" : notice ?? (status === "error" ? "The program stops with an error." : "The program does not finish.");
    return { checking: false, problem, model: new TraceModel(result.trace) };
  }, [last, code, input]);
}
