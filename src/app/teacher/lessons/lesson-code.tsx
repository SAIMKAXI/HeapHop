"use client";
// The program of a lesson. Its line numbers are buttons: one adds a checkpoint to its line, or
// opens the checkpoint that is there. The code itself stays an ordinary text box.
import { Check, LoaderCircle, Plus, TriangleAlert } from "lucide-react";
import type { CheckpointCheck, CheckpointRow } from "@/core/teacher-checkpoints";
import { CodeInput } from "@/ui/editor/code-input";
import { readsInput } from "@/ui/editor/text-edits";
import { validatedField } from "@/ui/styles";
import { cn } from "@/ui/utils";
import type { LessonRun } from "./use-lesson-check";

function LineButton({ line, blank, numbers, selected, broken, onPick }: {
  line: number; blank: boolean; selected: boolean; broken: boolean; onPick: () => void;
  /** The number of the checkpoint shown here, and how many the line has. */
  numbers: { shown: number; count: number } | null;
}) {
  const label = numbers ? `Checkpoint ${numbers.shown}, line ${line}${broken ? ", needs a fix" : ""}` : `Add a checkpoint at line ${line}`;
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={numbers ? selected : undefined} disabled={blank && !numbers} onClick={onPick}
      // Only the checkpoints are Tab stops; "Add checkpoint" adds one at the cursor's line.
      tabIndex={numbers ? 0 : -1} data-code-line={line} data-has-checkpoint={numbers ? numbers.shown : undefined}
      className="group flex h-full w-19 items-center gap-1 pl-2 pr-3 enabled:cursor-pointer enabled:hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:w-21 sm:pl-3">
      <span className={cn("relative flex size-5 shrink-0 items-center justify-center rounded-full font-sans text-[11px] font-bold leading-none",
        !numbers ? "text-accent opacity-0 group-hover:opacity-100 group-disabled:opacity-0"
          : broken ? (selected ? "bg-danger text-white" : "border-2 border-danger text-danger")
          : selected ? "bg-accent text-on-accent" : "border-2 border-accent text-accent")}>
        {numbers ? numbers.shown : <Plus size={14} aria-hidden />}
        {numbers && numbers.count > 1 && <span aria-hidden className="absolute -right-1 -top-1 size-2 rounded-full bg-accent ring-2 ring-code-bg" />}
      </span>
      <span className="flex-1 text-right">{line}</span>
    </button>
  );
}

function RunStatus({ run, rows, checks }: { run: LessonRun; rows: CheckpointRow[]; checks: Map<number, CheckpointCheck> }) {
  const broken = rows.flatMap((row, i) => (checks.get(row.id)?.problem ? [i + 1] : []));
  const [state, Icon, tone, text] = run.checking ? ["checking", LoaderCircle, "text-muted-foreground [&>svg]:animate-spin", "Checking the program…"] as const
    : run.problem ? ["problem", TriangleAlert, "text-danger", run.problem] as const
    : broken.length ? ["problem", TriangleAlert, "text-danger", `The program runs, but checkpoint${broken.length > 1 ? "s" : ""} ${broken.join(", ")} need${broken.length > 1 ? "" : "s"} a fix.`] as const
    : ["ok", Check, "text-success", `The program runs.${rows.length === 1 ? " Its checkpoint is reached." : rows.length ? ` All ${rows.length} checkpoints are reached.` : ""}`] as const;
  return <p role="status" data-lesson-check={state} className={cn("mt-3 flex items-start gap-2 text-sm", tone)}>
    <Icon size={16} className="mt-0.5 shrink-0" aria-hidden /><span className="min-w-0 whitespace-pre-line break-words">{text}</span>
  </p>;
}

export function LessonCode({ code, onCode, input, onInput, rows, checks, selected, onPickLine, onCaretLine, run, errors }: {
  code: string; onCode: (code: string) => void;
  input: string; onInput: (input: string) => void;
  /** The checkpoints in lesson order, and what the last run says about each. */
  rows: CheckpointRow[]; checks: Map<number, CheckpointCheck>;
  selected?: CheckpointRow;
  onPickLine: (line: number) => void;
  onCaretLine: (line: number) => void;
  run: LessonRun;
  errors: { code?: string; programInput?: string };
}) {
  const lines = code.split("\n");
  return (
    <section aria-label="C++ program" className="min-w-0">
      <div className={cn("h-[min(34rem,60dvh)] raised overflow-hidden rounded-2xl border-2 border-card-border has-[textarea:focus]:border-accent xl:h-[max(24rem,calc(100dvh-20rem))]", errors.code && "border-danger")} data-lesson-code>
        <CodeInput value={code} onChange={onCode} onCaretLine={onCaretLine} markedLine={Number(selected?.line) || undefined}
          gutter={(line) => {
            const here = rows.filter((row) => Number(row.line) === line);
            const shown = here.find((row) => row === selected) ?? here[0];
            return <LineButton line={line} blank={!lines[line - 1].trim()} selected={Boolean(shown) && shown === selected}
              numbers={shown ? { shown: rows.indexOf(shown) + 1, count: here.length } : null}
              broken={here.some((row) => checks.get(row.id)?.problem)} onPick={() => onPickLine(line)} />;
          }} />
      </div>
      {errors.code && <p className="mt-2 text-xs text-danger" role="alert">{errors.code}</p>}
      <RunStatus run={run} rows={rows} checks={checks} />
      {(readsInput(code) || input) && <div className="mt-4">
        <label htmlFor="lesson-input" className="mb-1.5 block text-sm font-semibold">Program input</label>
        <textarea id="lesson-input" rows={2} maxLength={5000} spellCheck={false} value={input} onChange={(e) => onInput(e.target.value)}
          aria-invalid={Boolean(errors.programInput)} className={`${validatedField} resize-y font-mono`} placeholder="for example: 10 20 30" />
        <p className="mt-1 text-xs text-muted-foreground">What cin reads, one value for each, in order.</p>
        {errors.programInput && <p className="mt-1 text-xs text-danger" role="alert">{errors.programInput}</p>}
      </div>}
    </section>
  );
}
