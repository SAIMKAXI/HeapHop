"use client";
// Upload a teaching material. The file goes straight from the browser to private storage through
// a one-time link (see prepareMaterialUpload), with a progress bar, then the server checks it.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { formatBytes, TEACHER_MATERIAL_MAX_BYTES, TEACHER_MATERIAL_TOPICS, TEACHER_MATERIAL_TYPES, TEACHER_STORAGE_QUOTA_BYTES } from "@/core/teacher-materials";
import { finishMaterialUpload, prepareMaterialUpload, type UploadFinish, type UploadStart } from "@/server/actions/teacher-materials";
import { TeacherNav } from "@/ui/teacher/teacher-nav";

const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent";
const button = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-60";
const ACCEPT = Object.keys(TEACHER_MATERIAL_TYPES).map((ext) => "." + ext).join(",");

type Phase = { kind: "idle" } | { kind: "checking" } | { kind: "uploading"; percent: number } | { kind: "saving" } | { kind: "error"; message: string };

/** Sends the file to the one-time storage link, reporting progress. */
function sendFile(url: string, file: File, contentType: string, onProgress: (percent: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

export function TeacherMaterialForm({ usedBytes }: { usedBytes: number }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const busy = phase.kind === "checking" || phase.kind === "uploading" || phase.kind === "saving";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = fileInput.current?.files?.[0];
    if (!file) return setPhase({ kind: "error", message: "Choose a file to upload." });
    if (file.size > TEACHER_MATERIAL_MAX_BYTES) return setPhase({ kind: "error", message: `This file is ${formatBytes(file.size)}. Files can be at most ${formatBytes(TEACHER_MATERIAL_MAX_BYTES)}.` });
    const fields = { title: form.get("title"), description: form.get("description"), topicSlug: form.get("topicSlug"), fileName: file.name, fileSize: file.size };
    setPhase({ kind: "checking" });
    const start: UploadStart = await prepareMaterialUpload(fields).catch(() => ({ error: "The upload could not be started. Check your connection and try again." }));
    if (!start.ok || !start.uploadUrl || !start.materialId || !start.contentType) {
      return setPhase({ kind: "error", message: start.error ?? "The upload could not be started." });
    }
    setPhase({ kind: "uploading", percent: 0 });
    const sent = await sendFile(start.uploadUrl, file, start.contentType, (percent) => setPhase({ kind: "uploading", percent }));
    if (!sent) return setPhase({ kind: "error", message: "The file could not be sent. Check your connection and try again." });
    setPhase({ kind: "saving" });
    const done: UploadFinish = await finishMaterialUpload({ ...fields, materialId: start.materialId }).catch(() => ({ error: "The file was sent but could not be checked. Try again." }));
    if (!done.ok) return setPhase({ kind: "error", message: done.error ?? "The upload could not be completed." });
    router.push(done.next ?? "/teacher");
    router.refresh();
  }

  return <div className="flex min-h-dvh flex-col bg-background">
    <AppHeader />
    <TeacherNav current="upload" />
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <a href="/teacher" className="text-sm text-muted-foreground hover:text-accent">← Teacher workspace</a>
      <header className="mb-7 mt-5">
        <p className="text-sm font-semibold tracking-wide text-accent">PRIVATE TEACHING MATERIALS</p>
        <h1 className="mt-2 text-3xl font-bold">Upload a material</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Add a lab manual, reading or C++ example to your private library. Sharing is a separate step.</p>
      </header>
      {phase.kind === "error" && <div data-upload-error><Banner kind="error">{phase.message}</Banner></div>}
      <form onSubmit={submit} className="space-y-5 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6" data-teacher-material-form>
        <div>
          <label htmlFor="material-title" className="mb-1.5 block text-sm font-semibold">Material title</label>
          <input id="material-title" name="title" className={field} minLength={2} maxLength={120} required placeholder="e.g. Linked Lists Lab Manual" />
        </div>
        <div>
          <label htmlFor="material-description" className="mb-1.5 block text-sm font-semibold">Description <span className="font-normal text-muted-foreground">(optional)</span></label>
          <textarea id="material-description" name="description" className={field} maxLength={500} rows={3} placeholder="What should students know before opening this file?" />
        </div>
        <div>
          <label htmlFor="material-topic" className="mb-1.5 block text-sm font-semibold">Add to a Learn module <span className="font-normal text-muted-foreground">(optional)</span></label>
          <select id="material-topic" name="topicSlug" defaultValue="" className={field}>
            <option value="">Private library only — do not add to Learn</option>
            {TEACHER_MATERIAL_TOPICS.map((topic) => <option key={topic.value} value={topic.value}>{topic.label}</option>)}
          </select>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">Choose where this lecture belongs. It appears in that module for your enrolled students only after you explicitly share it with your classroom.</p>
        </div>
        <div>
          <label htmlFor="material-file" className="mb-1.5 block text-sm font-semibold">File</label>
          <input id="material-file" ref={fileInput} name="file" type="file" required accept={ACCEPT} className={field} data-material-file />
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Allowed: PDF, DOCX and C++ source or header files. Maximum size: {formatBytes(TEACHER_MATERIAL_MAX_BYTES)} per file.
            You have used <span data-storage-used>{formatBytes(usedBytes)}</span> of {formatBytes(TEACHER_STORAGE_QUOTA_BYTES)}. The file is private until you share it with your classroom.
          </p>
        </div>
        {busy && (
          <div role="status" aria-live="polite" data-upload-progress>
            <p className="text-sm font-semibold">
              {phase.kind === "checking" ? "Getting ready…" : phase.kind === "uploading" ? `Uploading… ${phase.percent}%` : "Checking the file…"}
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-card-border">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${phase.kind === "uploading" ? phase.percent : phase.kind === "saving" ? 100 : 5}%` }} />
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={button} disabled={busy}>{busy ? "Uploading…" : "Upload privately"}</button>
          <a href="/teacher" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Cancel</a>
        </div>
      </form>
    </main>
  </div>;
}
