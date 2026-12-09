import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { TEACHER_MATERIAL_MAX_BYTES, TEACHER_MATERIAL_TOPICS } from "@/core/teacher-materials";
import { uploadTeacherMaterial } from "@/server/actions/teacher-materials";

const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent";
const button = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent hover:opacity-90";

export function TeacherMaterialForm({ error }: { error?: string }) {
  return <div className="flex min-h-dvh flex-col bg-background">
    <AppHeader />
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <a href="/teacher" className="text-sm text-muted-foreground hover:text-accent">← Teacher workspace</a>
      <header className="mb-7 mt-5">
        <p className="text-sm font-semibold tracking-wide text-accent">PRIVATE TEACHING MATERIALS</p>
        <h1 className="mt-2 text-3xl font-bold">Upload a material</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Add a lab manual, reading, C++ example or text handout to your private library. Sharing is a separate step.</p>
      </header>
      {error && <Banner kind="error">{error}</Banner>}
      <form action={uploadTeacherMaterial} className="space-y-5 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6" data-teacher-material-form>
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
          <input id="material-file" name="file" type="file" required
            accept=".pdf,.docx,.cpp,.cc,.cxx,.h,.hpp,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className={field} data-material-file />
          <p className="mt-2 text-xs leading-5 text-muted-foreground">Allowed: PDF, DOCX, C++ source/header and TXT. Maximum size: {TEACHER_MATERIAL_MAX_BYTES / 1024 / 1024} MiB. The file is private until you share it with your classroom.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={button}>Upload privately</button>
          <a href="/teacher" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Cancel</a>
        </div>
      </form>
    </main>
  </div>;
}
