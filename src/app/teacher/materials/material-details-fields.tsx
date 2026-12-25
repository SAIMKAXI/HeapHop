"use client";
// What a teacher writes about a file: the same three fields when uploading it and when editing it.
import { TEACHER_MATERIAL_TOPICS, type MaterialEditState } from "@/core/teacher-materials";
import { validatedField } from "@/ui/styles";

const label = "mb-1.5 block text-sm font-semibold";

export function MaterialDetailsFields({ values, errors }: { values?: MaterialEditState["values"]; errors?: MaterialEditState["fields"] }) {
  const problem = (text?: string) => text && <p className="mt-1 text-xs text-danger" role="alert">{text}</p>;
  return <>
    <div>
      <label htmlFor="material-title" className={label}>Material title</label>
      <input id="material-title" name="title" className={validatedField} minLength={2} maxLength={120} required placeholder="e.g. Linked Lists Lab Manual"
        defaultValue={values?.title} aria-invalid={Boolean(errors?.title)} />
      {problem(errors?.title)}
    </div>
    <div>
      <label htmlFor="material-description" className={label}>Description <span className="font-normal text-muted-foreground">(optional)</span></label>
      <textarea id="material-description" name="description" className={validatedField} maxLength={500} rows={3} placeholder="What should students know before opening this file?"
        defaultValue={values?.description} aria-invalid={Boolean(errors?.description)} />
      {problem(errors?.description)}
    </div>
    <div>
      <label htmlFor="material-topic" className={label}>Add to a Learn module <span className="font-normal text-muted-foreground">(optional)</span></label>
      {/* The key shows the select afresh with the module that was sent, after React resets the form. */}
      <select key={values?.topicSlug} id="material-topic" name="topicSlug" defaultValue={values?.topicSlug ?? ""} className={validatedField} aria-invalid={Boolean(errors?.topicSlug)}>
        <option value="">Private library only — do not add to Learn</option>
        {TEACHER_MATERIAL_TOPICS.map((topic) => <option key={topic.value} value={topic.value}>{topic.label}</option>)}
      </select>
      {problem(errors?.topicSlug)}
      <p className="mt-2 text-xs leading-5 text-muted-foreground">Choose where this lecture belongs. It appears in that module for your enrolled students only after you explicitly share it with your classroom.</p>
    </div>
  </>;
}
