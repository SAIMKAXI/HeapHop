"use client";
// The one checkpoint being edited, beside the code.
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { RefObject } from "react";
import type { CheckpointCheck, CheckpointRow } from "@/core/teacher-checkpoints";
import { MAX_CHECKPOINTS } from "@/core/teacher-lessons";
import { card, dangerButton, iconButton, secondaryButton, validatedField } from "@/ui/styles";
import { cn } from "@/ui/utils";

const label = "mb-1.5 block text-sm font-semibold";
const optional = <span className="font-normal text-muted-foreground">(optional)</span>;

export function CheckpointPanel({ rows, selected, check, error, textRef, onSelect, onChange, onAdd, onRemove }: {
  rows: CheckpointRow[]; selected?: CheckpointRow;
  /** What the last run says about it; undefined while the program is being checked or doesn't run. */
  check?: CheckpointCheck;
  error?: string;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onSelect: (id: number) => void;
  onChange: (change: Partial<CheckpointRow>) => void;
  /** Adds one at the line the cursor is on. */
  onAdd: () => void;
  onRemove: () => void;
}) {
  const index = selected ? rows.indexOf(selected) : -1;
  const add = <button type="button" data-add-checkpoint disabled={rows.length >= MAX_CHECKPOINTS} onClick={onAdd} className={`${secondaryButton} gap-2 disabled:cursor-not-allowed disabled:opacity-40`}>
    <Plus size={16} aria-hidden /> Add checkpoint
  </button>;
  const problem = error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>;

  if (!selected) return (
    <section aria-label="Checkpoints" className={`${card} self-start`} data-checkpoint-editor>
      <h2 className="text-lg font-bold">Checkpoints</h2>
      <p className="mb-4 mt-2 text-sm leading-6 text-muted-foreground" data-no-checkpoints>
        Click a line number to add one. The lesson stops there and shows the student your explanation. You can also save without any.
      </p>
      {add}{problem}
    </section>
  );

  // The question that is chosen stays in the list while the program is being checked.
  const pointers = [...new Set([...(check?.pointers ?? []), ...(selected.predict ? [selected.predict] : [])])];
  const step = (by: 1 | -1, name: string, Icon: typeof ChevronLeft) => <button type="button" aria-label={`${name} checkpoint`} title={`${name} checkpoint`}
    disabled={!rows[index + by]} onClick={() => onSelect(rows[index + by].id)} className={`${iconButton} disabled:opacity-40`}><Icon size={16} aria-hidden /></button>;
  return (
    <section aria-label={`Checkpoint ${index + 1}`} className={`${card} scroll-mt-20 self-start`} data-checkpoint-editor data-checkpoint={index + 1}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Checkpoint {index + 1} of {rows.length}</h2>
        <span className="flex gap-1.5">{step(-1, "Previous", ChevronLeft)}{step(1, "Next", ChevronRight)}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-muted-foreground">
        <label htmlFor="checkpoint-line">Stops at line</label>
        <input id="checkpoint-line" type="number" min={1} value={selected.line} onChange={(e) => onChange({ line: e.target.value, lost: undefined })} className={cn(validatedField, "w-17 px-2.5 py-1.5 text-foreground")} />
        <label htmlFor="checkpoint-occurrence">run</label>
        <input id="checkpoint-occurrence" type="number" min={1} max={500} value={selected.occurrence} onChange={(e) => onChange({ occurrence: e.target.value })} className={cn(validatedField, "w-15 px-2.5 py-1.5 text-foreground")} />
        {check && check.runs > 0 && <span data-line-runs>of {check.runs}</span>}
      </div>
      {check?.problem && <p className="mt-3 text-sm text-danger" data-checkpoint-problem>{check.problem}</p>}
      <div className="mt-4">
        <label htmlFor="checkpoint-title" className={label}>Title {optional}</label>
        <input id="checkpoint-title" maxLength={80} value={selected.title} onChange={(e) => onChange({ title: e.target.value })} className={validatedField} placeholder="e.g. The head pointer moves" />
      </div>
      <div className="mt-4">
        <label htmlFor="checkpoint-text" className={label}>What the student reads</label>
        <textarea ref={textRef} id="checkpoint-text" rows={4} maxLength={500} value={selected.text} onChange={(e) => onChange({ text: e.target.value })}
          aria-invalid={Boolean(error) && !selected.text.trim()} className={`${validatedField} resize-y`} placeholder="Explain what to notice at this point." />
      </div>
      <div className="mt-4">
        <label htmlFor="checkpoint-predict" className={label}>Ask where a pointer will point {optional}</label>
        <select id="checkpoint-predict" value={selected.predict} onChange={(e) => onChange({ predict: e.target.value })} aria-describedby="checkpoint-predict-help" className={validatedField}>
          <option value="">No question</option>
          {pointers.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <p id="checkpoint-predict-help" className="mt-1 text-xs text-muted-foreground">
          {check && !check.problem && !pointers.length ? "No pointer to a node here to ask about." : "The student answers before the line runs. HeapHop works out the right answer."}
        </p>
      </div>
      {problem}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        {add}
        <button type="button" className={dangerButton} onClick={onRemove} aria-label={`Remove checkpoint ${index + 1}`} data-remove-checkpoint>Remove</button>
      </div>
    </section>
  );
}
