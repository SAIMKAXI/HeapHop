"use client";
// Edit what an uploaded file is called and where it appears, without uploading it again.
import { useActionState, useState } from "react";
import type { MaterialEditState } from "@/core/teacher-materials";
import { updateTeacherMaterial } from "@/server/actions/teacher-materials";
import { Banner } from "@/ui/auth/form-bits";
import { AppHeader } from "@/ui/site/app-header";
import { useUnsavedWarning } from "@/ui/site/use-unsaved-warning";
import { card, primaryButton } from "@/ui/styles";
import { TeacherNav } from "@/ui/teacher/teacher-nav";
import { MaterialDetailsFields } from "./material-details-fields";

export function MaterialEditForm({ materialId, fileName, values, sharedWith }: {
  materialId: string; fileName: string; values: NonNullable<MaterialEditState["values"]>; sharedWith: string[];
}) {
  const [state, action, pending] = useActionState<MaterialEditState, FormData>(updateTeacherMaterial, {});
  const [edited, setEdited] = useState(false);
  useUnsavedWarning(edited && !pending);
  return <div className="flex min-h-dvh flex-col bg-background">
    <AppHeader current="teacher" />
    <TeacherNav />
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <a href="/teacher#materials" className="text-sm text-muted-foreground hover:text-accent">← Teacher workspace</a>
      <header className="mb-7 mt-5">
        <h1 className="text-3xl font-bold">Edit file details</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground"><span className="break-all font-semibold text-foreground">{fileName}</span> itself stays the same. To replace it, upload the new version and delete this one.</p>
        {sharedWith.length > 0 && <p className="mt-2 text-sm leading-6 text-muted-foreground" data-material-audience>Students in <span className="font-semibold text-foreground">{sharedWith.join(", ")}</span> see your changes as soon as you save.</p>}
      </header>
      {state.error && <Banner kind="error">{state.error}</Banner>}
      <form action={action} onChange={() => setEdited(true)} className={`${card} space-y-5`} data-material-edit-form>
        <input type="hidden" name="materialId" value={materialId} />
        <MaterialDetailsFields values={state.values ?? values} errors={state.fields} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={`${primaryButton} disabled:cursor-wait disabled:opacity-50`} disabled={pending}>{pending ? "Saving…" : "Save changes"}</button>
          <a href="/teacher#materials" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Cancel</a>
        </div>
      </form>
    </main>
  </div>;
}
