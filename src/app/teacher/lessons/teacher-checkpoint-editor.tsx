"use client";

import { useState } from "react";
import type { TeacherLessonCheckpointDraft } from "@/core/teacher-lessons";
import { validatedField } from "@/ui/styles";

const emptyCheckpoint = (): TeacherLessonCheckpointDraft => ({
  line: "",
  occurrence: "1",
  title: "",
  text: "",
  predict: "",
});

export function TeacherCheckpointEditor({
  initial,
  onEdit,
  error,
}: {
  initial: TeacherLessonCheckpointDraft[];
  /** Called when a checkpoint is added or removed; typing is reported by the form itself. */
  onEdit: () => void;
  error?: string;
}) {
  const [rows, setRows] = useState<TeacherLessonCheckpointDraft[]>(initial);

  function update(index: number, field: keyof TeacherLessonCheckpointDraft, value: string) {
    setRows((current) => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
  }

  function remove(index: number) {
    setRows((current) => current.filter((_, i) => i !== index));
    onEdit();
  }

  return (
    <section className="space-y-4 border-t border-card-border pt-5" data-checkpoint-editor>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Guided checkpoints</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
            Pause the lesson at a source line and give the student a short explanation. Add a pointer prediction when you want HeapHop to ask where a pointer will point after that line runs.
          </p>
        </div>
        <span className="rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">{rows.length}/30</span>
      </div>

      {rows.length === 0 && (
        <p className="rounded-xl border border-dashed border-card-border px-4 py-5 text-sm text-muted-foreground">
          No checkpoints yet. Your lesson can be saved without them; add them whenever the program is ready.
        </p>
      )}

      {rows.map((row, index) => (
        <fieldset key={index} className="rounded-xl border border-card-border p-4 sm:p-5" data-checkpoint-row={index}>
          <legend className="mb-4 text-sm font-semibold">Checkpoint {index + 1}</legend>
          <div className="mb-4 flex justify-end">
            <button type="button" aria-label={"Remove checkpoint " + (index + 1)} onClick={() => remove(index)} className="text-xs font-semibold text-danger hover:underline">
              Remove
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={"checkpoint-line-" + index} className="mb-1.5 block text-xs font-semibold">Source line</label>
              <input id={"checkpoint-line-" + index} name="checkpointLine" type="number" min={1} max={3000} required
                value={row.line} onChange={(event) => update(index, "line", event.target.value)}
                className={validatedField} placeholder="e.g. 8" />
            </div>
            <div>
              <label htmlFor={"checkpoint-occurrence-" + index} className="mb-1.5 block text-xs font-semibold">Occurrence on this line</label>
              <input id={"checkpoint-occurrence-" + index} name="checkpointOccurrence" type="number" min={1} max={500} required
                value={row.occurrence} onChange={(event) => update(index, "occurrence", event.target.value)}
                className={validatedField} />
              <p className="mt-1 text-[11px] text-muted-foreground">Use 1 for the first time a loop reaches the line.</p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={"checkpoint-title-" + index} className="mb-1.5 block text-xs font-semibold">Checkpoint title <span className="font-normal text-muted-foreground">(optional)</span></label>
              <input id={"checkpoint-title-" + index} name="checkpointTitle" maxLength={80}
                value={row.title} onChange={(event) => update(index, "title", event.target.value)}
                className={validatedField} placeholder="e.g. The head pointer moves" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={"checkpoint-text-" + index} className="mb-1.5 block text-xs font-semibold">Student explanation</label>
              <textarea id={"checkpoint-text-" + index} name="checkpointText" rows={3} maxLength={500} required
                value={row.text} onChange={(event) => update(index, "text", event.target.value)}
                className={validatedField + " resize-y"} placeholder="Explain what the student should notice at this point…" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={"checkpoint-predict-" + index} className="mb-1.5 block text-xs font-semibold">Pointer prediction variable <span className="font-normal text-muted-foreground">(optional)</span></label>
              <input id={"checkpoint-predict-" + index} name="checkpointPredict" maxLength={80}
                value={row.predict} onChange={(event) => update(index, "predict", event.target.value)}
                className={validatedField + " font-mono"} placeholder="e.g. head" />
              <p className="mt-1 text-[11px] text-muted-foreground">Use a pointer variable such as head, current or tail. HeapHop derives the correct answer from the program trace.</p>
            </div>
          </div>
        </fieldset>
      ))}

      <button type="button" data-add-checkpoint disabled={rows.length >= 30}
        onClick={() => { setRows((current) => [...current, emptyCheckpoint()]); onEdit(); }}
        className="inline-flex min-h-10 items-center rounded-full border border-card-border px-4 py-2 text-xs font-semibold hover:border-accent disabled:cursor-not-allowed disabled:opacity-40">
        + Add checkpoint
      </button>
      {error && <p className="text-xs text-danger" role="alert">{error}</p>}
    </section>
  );
}
