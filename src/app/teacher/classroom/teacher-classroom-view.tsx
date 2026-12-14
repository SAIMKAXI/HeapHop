import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import {
  createClassroom, decideJoinRequest, deleteClassroom, removeClassroomMember, renameClassroom, rotateClassroomCode,
  setClassroomArchived, shareTeacherLesson, shareTeacherMaterial,
} from "@/server/actions/teacher-classroom";
import { describeExpiry, EXPIRY_OPTIONS, isCodeExpired, MAX_CLASSROOM_STUDENTS, MAX_CLASSROOMS } from "@/core/classrooms";
import { TeacherNav } from "@/ui/teacher/teacher-nav";

export type ClassroomSummary = {
  classroom_id: string; name: string; join_code: string; join_code_expires_at: string | null;
  archived_at: string | null; created_at: string; member_count: number; pending_count: number;
};
type Member = { student_id: string; full_name: string; university: string; joined_at: string };
type Request = { student_id: string; full_name: string; university: string; requested_at: string };
type Lesson = { id: string; title: string; shared: boolean };
type Material = { id: string; title: string; file_name: string; size_bytes: number; shared: boolean };

const card = "rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6";
const button = "inline-flex min-h-10 items-center justify-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent disabled:opacity-50";
const primary = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90";
const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" });

function ExpirySelect({ id, defaultDays = 7 }: { id: string; defaultDays?: number | null }) {
  return <select id={id} name="expiryDays" defaultValue={defaultDays === null ? "never" : String(defaultDays)} className={field} data-expiry-select>
    {EXPIRY_OPTIONS.map((option) => <option key={option.label} value={option.days === null ? "never" : String(option.days)}>{option.label}</option>)}
  </select>;
}

function Shell({ children, back }: { children: React.ReactNode; back: { href: string; label: string } }) {
  return <div className="flex min-h-dvh flex-col bg-background" data-teacher-classroom>
    <AppHeader />
    <TeacherNav current="classrooms" />
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <a href={back.href} className="text-sm text-muted-foreground hover:text-accent">← {back.label}</a>
      {children}
    </main>
  </div>;
}

// ---------------------------------------------------------------- list of classrooms

export function TeacherClassroomListView({ classrooms, notice, error }: { classrooms: ClassroomSummary[]; notice?: string; error?: string }) {
  const active = classrooms.filter((c) => !c.archived_at);
  const archived = classrooms.filter((c) => c.archived_at);
  const full = classrooms.length >= MAX_CLASSROOMS;
  return <Shell back={{ href: "/teacher", label: "Teacher workspace" }}>
    <header className="mb-7 mt-5">
      <p className="text-sm font-semibold tracking-wide text-accent">CLASSROOM MANAGEMENT</p>
      <h1 className="mt-2 text-3xl font-bold">Your classrooms</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Run up to {MAX_CLASSROOMS} classrooms, for example one per section, with up to {MAX_CLASSROOM_STUDENTS} students each. Each has its own join code, roster and shared items.
        Students who enter a code wait until you approve them.
      </p>
    </header>
    {notice && <Banner kind="ok">{notice}</Banner>}
    {error && <Banner kind="error">{error}</Banner>}

    <section className="grid gap-4 md:grid-cols-2" data-classroom-list>
      {active.map((c) => <ClassroomCard key={c.classroom_id} classroom={c} />)}
    </section>

    <section className={card + " mt-4"} data-create-classroom>
      <h2 className="font-bold">Create a classroom</h2>
      <p className="mt-2 text-sm text-muted-foreground">{classrooms.length} of {MAX_CLASSROOMS} classrooms used. Archived classrooms count too; deleting one frees its place.</p>
      {full ? <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground" data-classroom-limit>Delete a classroom you no longer need before creating another. Open it and use Delete classroom under Settings.</p> : (
        <form action={createClassroom} className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="classroom-name" className="mb-1.5 block text-sm font-semibold">Classroom name</label>
            <input id="classroom-name" name="name" required minLength={2} maxLength={80} placeholder="e.g. DSA Lab, Section B" className={field} />
          </div>
          <div>
            <label htmlFor="classroom-expiry" className="mb-1.5 block text-sm font-semibold">Join code expires after</label>
            <ExpirySelect id="classroom-expiry" />
          </div>
          <button type="submit" className={primary}>Create classroom</button>
        </form>
      )}
    </section>

    {archived.length > 0 && <section className="mt-6" data-archived-classrooms>
      <h2 className="font-bold">Archived classrooms</h2>
      <p className="mt-1 text-sm text-muted-foreground">Read-only. Students keep access to what you shared, but no one can join and nothing can be shared or unshared.</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">{archived.map((c) => <ClassroomCard key={c.classroom_id} classroom={c} />)}</div>
    </section>}
  </Shell>;
}

function ClassroomCard({ classroom: c }: { classroom: ClassroomSummary }) {
  return <a href={`/teacher/classroom/${c.classroom_id}`} className={card + " block transition-colors hover:border-accent"} data-classroom-card={c.classroom_id}>
    <div className="flex items-start justify-between gap-3">
      <h3 className="text-lg font-bold">{c.name}</h3>
      {c.archived_at
        ? <span className="rounded-full border border-card-border px-2 py-0.5 text-xs text-muted-foreground">Archived</span>
        : c.pending_count > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent" data-pending-badge>{c.pending_count} to review</span>}
    </div>
    <p className="mt-2 text-sm text-muted-foreground">{c.member_count} student{c.member_count === 1 ? "" : "s"}</p>
    {!c.archived_at && <p className="mt-1 text-xs text-muted-foreground">Code <span className="font-mono font-semibold text-foreground">{c.join_code}</span> · {describeExpiry(c.join_code_expires_at)}</p>}
  </a>;
}

// ---------------------------------------------------------------- one classroom

export function TeacherClassroomDetailView({ classroom: c, members, requests, lessons, materials, notice, error }: {
  classroom: ClassroomSummary; members: Member[]; requests: Request[]; lessons: Lesson[]; materials: Material[]; notice?: string; error?: string;
}) {
  const archived = Boolean(c.archived_at);
  const hidden = <input type="hidden" name="classroomId" value={c.classroom_id} />;
  return <Shell back={{ href: "/teacher/classroom", label: "All classrooms" }}>
    <header className="mb-7 mt-5">
      <p className="text-sm font-semibold tracking-wide text-accent">{archived ? "ARCHIVED CLASSROOM · READ-ONLY" : "CLASSROOM"}</p>
      <h1 className="mt-2 text-3xl font-bold" data-classroom-name>{c.name}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Created {day(c.created_at)} · {c.member_count} student{c.member_count === 1 ? "" : "s"}</p>
    </header>
    {notice && <Banner kind="ok">{notice}</Banner>}
    {error && <Banner kind="error">{error}</Banner>}

    <section className="grid gap-4 md:grid-cols-2">
      <div className={card} data-classroom-code-card>
        <h2 className="font-bold">Join code</h2>
        {archived ? <p className="mt-2 text-sm text-muted-foreground">Archived classrooms don&apos;t accept join requests.</p> : <>
          <p className="mt-2 text-sm text-muted-foreground">Give this code only to students you expect. Entering it sends you a request to approve; it doesn&apos;t enrol anyone by itself.</p>
          <p className={`my-4 rounded-xl border border-card-border bg-background px-4 py-4 text-center font-mono text-2xl font-bold tracking-[0.25em] ${isCodeExpired(c.join_code_expires_at) ? "line-through opacity-60" : ""}`} data-classroom-code>{c.join_code}</p>
          <p className="text-xs text-muted-foreground" data-code-expiry>{describeExpiry(c.join_code_expires_at)}</p>
          <form action={rotateClassroomCode} className="mt-4 flex flex-wrap items-end gap-2">
            {hidden}
            <div className="min-w-40 flex-1"><label htmlFor="rotate-expiry" className="mb-1 block text-xs font-semibold">New code expires after</label><ExpirySelect id="rotate-expiry" /></div>
            <button className={button} type="submit" data-rotate-code>Change code</button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Changing the code stops the old one at once. Enrolled students stay enrolled.</p>
        </>}
      </div>

      <div className={card} data-classroom-settings>
        <h2 className="font-bold">Settings</h2>
        <form action={renameClassroom} className="mt-4 flex flex-wrap items-end gap-2">
          {hidden}
          <div className="min-w-40 flex-1"><label htmlFor="rename" className="mb-1 block text-xs font-semibold">Classroom name</label>
            <input id="rename" name="name" required minLength={2} maxLength={80} defaultValue={c.name} className={field} /></div>
          <button className={button} type="submit">Rename</button>
        </form>
        <form action={setClassroomArchived} className="mt-5 border-t border-card-border pt-4">
          {hidden}
          <input type="hidden" name="archived" value={archived ? "0" : "1"} />
          <p className="mb-3 text-xs leading-5 text-muted-foreground">{archived
            ? "Restoring makes this classroom active again, so students can request to join and you can change sharing."
            : "Archive at the end of term: pending requests are dropped, no one can join, and sharing is frozen. Students keep read-only access to what you shared."}</p>
          <button className={button} type="submit" data-toggle-archive>{archived ? "Restore classroom" : "Archive classroom"}</button>
        </form>
        <details className="mt-5 border-t border-card-border pt-4" data-delete-classroom>
          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center rounded-full border border-danger/40 px-3 py-1.5 text-xs font-semibold text-danger hover:border-danger">Delete classroom…</summary>
          <form action={deleteClassroom} className="mt-3 space-y-2 rounded-xl border-2 border-danger/40 bg-background/40 p-3">
            {hidden}
            <p className="text-xs leading-5 text-muted-foreground">
              This permanently deletes <span className="font-semibold text-foreground">{c.name}</span>: its join code, its {c.member_count} enrolled student{c.member_count === 1 ? "" : "s"} lose access to everything you shared here, and pending requests are dropped. Your lessons and files stay in your workspace. It cannot be undone.
            </p>
            <label className="block text-xs font-semibold">Type the classroom name to confirm
              <input name="confirmName" autoComplete="off" placeholder={c.name} className={field + " mt-1"} data-confirm-classroom-name />
            </label>
            <button type="submit" className="inline-flex min-h-9 w-full items-center justify-center rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90" data-confirm-delete-classroom>Delete classroom</button>
          </form>
        </details>
      </div>
    </section>

    {!archived && <section className={card + " mt-4"} data-join-requests>
      <h2 className="font-bold">Join requests <span className="font-normal text-muted-foreground">({requests.length})</span></h2>
      <p className="mt-2 text-sm text-muted-foreground">Check each name against your class list. Approved students can open what you share with this classroom.</p>
      {requests.length ? <ul className="mt-4 divide-y divide-card-border">{requests.map((r) =>
        <li key={r.student_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-join-request={r.student_id}>
          <div className="min-w-0"><p className="font-semibold">{r.full_name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{r.university} · Requested {day(r.requested_at)}</p></div>
          <div className="flex gap-2">
            <form action={decideJoinRequest}>{hidden}<input type="hidden" name="studentId" value={r.student_id} /><input type="hidden" name="approve" value="1" />
              <button type="submit" className={primary} data-approve-request>Approve</button></form>
            <form action={decideJoinRequest}>{hidden}<input type="hidden" name="studentId" value={r.student_id} /><input type="hidden" name="approve" value="0" />
              <button type="submit" className={button} data-reject-request>Reject</button></form>
          </div>
        </li>)}</ul>
        : <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground">No requests waiting.</p>}
    </section>}

    <section className={card + " mt-4"} data-classroom-members>
      <h2 className="font-bold">Enrolled students <span className="font-normal text-muted-foreground">({members.length})</span></h2>
      {members.length ? <ul className="mt-4 divide-y divide-card-border">{members.map((m) =>
        <li key={m.student_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-classroom-member={m.student_id}>
          <div className="min-w-0"><p className="font-semibold">{m.full_name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{m.university} · Joined {day(m.joined_at)}</p></div>
          <details className="relative">
            <summary className="inline-flex min-h-9 cursor-pointer list-none items-center rounded-full border border-danger/40 px-3 py-1.5 text-xs font-semibold text-danger hover:border-danger">Remove…</summary>
            <form action={removeClassroomMember} className="absolute right-0 z-10 mt-2 w-64 rounded-xl border-2 border-danger/40 bg-card p-3 shadow-xl">
              {hidden}<input type="hidden" name="studentId" value={m.student_id} />
              <p className="text-xs leading-5 text-muted-foreground">Remove {m.full_name} from {c.name}? They immediately lose access to what you shared with this classroom.</p>
              <button type="submit" className="mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">Remove student</button>
            </form>
          </details>
        </li>)}</ul>
        : <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground">No students enrolled yet.</p>}
    </section>

    <ShareList title="Lessons shared with this classroom" empty="Create a lesson draft in your workspace first." archived={archived}
      items={lessons.map((l) => ({ id: l.id, title: l.title, meta: "", shared: l.shared, preview: `/teacher/lessons/${l.id}/preview` }))}
      action={shareTeacherLesson} field="lessonId" classroomId={c.classroom_id} data="lesson" />
    <ShareList title="Files shared with this classroom" empty="Upload a file in your workspace first." archived={archived}
      items={materials.map((m) => ({ id: m.id, title: m.title, meta: `${m.file_name} · ${Math.max(1, Math.ceil(m.size_bytes / 1024))} KB`, shared: m.shared, preview: `/materials/${m.id}/preview` }))}
      action={shareTeacherMaterial} field="materialId" classroomId={c.classroom_id} data="material" />
  </Shell>;
}

function ShareList({ title, empty, items, action, field: name, classroomId, archived, data }: {
  title: string; empty: string; archived: boolean; classroomId: string; field: string; data: string;
  items: { id: string; title: string; meta: string; shared: boolean; preview: string }[];
  action: (form: FormData) => Promise<void>;
}) {
  return <section className={card + " mt-4"} data-share-list={data}>
    <h2 className="font-bold">{title}</h2>
    <p className="mt-2 text-sm text-muted-foreground">{archived
      ? "Sharing is frozen while the classroom is archived."
      : "Only students enrolled in this classroom can open what you share here. Other classrooms are not affected."}</p>
    {items.length ? <div className="mt-4 divide-y divide-card-border">{items.map((item) =>
      <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-share-item={item.id}>
        <div><h3 className="font-semibold">{item.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{item.meta ? item.meta + " · " : ""}{item.shared ? "Shared with this classroom" : "Not shared here"}</p></div>
        <div className="flex items-center gap-2">
          <a href={item.preview} target="_blank" rel="noopener noreferrer" className={button}>Preview</a>
          {!archived && <form action={action}>
            <input type="hidden" name="classroomId" value={classroomId} />
            <input type="hidden" name={name} value={item.id} />
            <input type="hidden" name="shared" value={item.shared ? "0" : "1"} />
            <button type="submit" className={button} data-toggle-sharing>{item.shared ? "Stop sharing" : "Share here"}</button>
          </form>}
        </div>
      </article>)}</div>
      : <p className="mt-4 text-sm text-muted-foreground">{empty}</p>}
  </section>;
}
