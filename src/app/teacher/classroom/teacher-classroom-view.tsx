import { InPlaceForm, InPlaceNotices } from "@/app/_parts/in-place";
import { AppHeader } from "@/ui/site/app-header";
import { Banner } from "@/ui/auth/form-bits";
import { LocalDate } from "@/ui/site/local-time";
import { Popover } from "@/ui/site/popover";
import { SubmitButton } from "@/ui/site/submit-button";
import {
  createClassroom, deleteClassroom, removeClassroomMember, renameClassroom, rotateClassroomCode, setClassroomArchived,
} from "@/server/actions/teacher-classroom";
import {
  EXPIRY_OPTIONS, isCodeExpired, MAX_CLASSROOM_STUDENTS, MAX_CLASSROOMS,
  type ClassroomMember, type ClassroomRequest, type ClassroomSummary,
} from "@/core/classrooms";
import { TeacherNav } from "@/ui/teacher/teacher-nav";
import { ShareToggle } from "../share-toggle";
import { CodeExpiry } from "./code-expiry";
import { CopyJoinCode } from "./copy-buttons";
import { JoinRequests } from "./join-requests";
import { card, confirmDangerButton, dangerButton, field, panel, primaryButton, secondaryButton } from "@/ui/styles";

type Lesson = { id: string; title: string; shared: boolean };
type Material = { id: string; title: string; file_name: string; size_bytes: number; shared: boolean };

const button = secondaryButton;

function ExpirySelect({ id, defaultDays = 7 }: { id: string; defaultDays?: number | null }) {
  return <select id={id} name="expiryDays" defaultValue={defaultDays === null ? "never" : String(defaultDays)} className={field} data-expiry-select>
    {EXPIRY_OPTIONS.map((option) => <option key={option.label} value={option.days === null ? "never" : String(option.days)}>{option.label}</option>)}
  </select>;
}

function Shell({ children, back }: { children: React.ReactNode; back: { href: string; label: string } }) {
  return <div className="flex min-h-dvh flex-col bg-background" data-teacher-classroom>
    <AppHeader current="teacher" />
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
          <SubmitButton className={primaryButton} pendingLabel="Creating…">Create classroom</SubmitButton>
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
    {!c.archived_at && <p className="mt-1 text-xs text-muted-foreground">Code <span className="font-mono font-semibold text-foreground">{c.join_code}</span> · <CodeExpiry expiresAt={c.join_code_expires_at} /></p>}
  </a>;
}

// ---------------------------------------------------------------- one classroom

// The everyday work comes first (code, requests, students, shared items) and the settings last.
export function TeacherClassroomDetailView({ classroom: c, members, requests, lessons, materials, notice }: {
  classroom: ClassroomSummary; members: ClassroomMember[]; requests: ClassroomRequest[]; lessons: Lesson[]; materials: Material[]; notice?: string;
}) {
  const archived = Boolean(c.archived_at);
  const hidden = <input type="hidden" name="classroomId" value={c.classroom_id} />;
  return <InPlaceNotices><Shell back={{ href: "/teacher/classroom", label: "All classrooms" }}>
    <header className="mb-6 mt-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold tracking-wide text-accent">{archived ? "ARCHIVED CLASSROOM · READ-ONLY" : "CLASSROOM"}</p>
        <h1 className="mt-2 break-words text-3xl font-bold" data-classroom-name>{c.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Created <LocalDate iso={c.created_at} /> · {c.member_count} student{c.member_count === 1 ? "" : "s"}</p>
      </div>
      <a href="#settings" className={button}>Settings</a>
    </header>
    {notice && <Banner kind="ok">{notice}</Banner>}

    {!archived && <section className={`${panel} mb-4 px-5 py-4 sm:px-6`} data-classroom-code-card>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-xs font-semibold text-muted-foreground">Join code</h2>
          <p className={`font-mono text-2xl font-bold tracking-[0.2em] ${isCodeExpired(c.join_code_expires_at) ? "line-through opacity-60" : ""}`} data-classroom-code>{c.join_code}</p>
          <p className="text-xs text-muted-foreground" data-code-expiry><CodeExpiry expiresAt={c.join_code_expires_at} /></p>
        </div>
        <CopyJoinCode code={c.join_code} />
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">Give it only to students you expect. The code or link sends you a request to approve; it doesn&apos;t enrol anyone by itself.</p>
    </section>}

    {!archived && <JoinRequests classroomId={c.classroom_id} requests={requests} />}

    <section className={card + " mt-4"} data-classroom-members>
      <h2 className="font-bold">Enrolled students <span className="font-normal text-muted-foreground">({members.length})</span></h2>
      {members.length ? <ul className="mt-4 divide-y divide-card-border">{members.map((m) =>
        <li key={m.student_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-classroom-member={m.student_id}>
          <div className="min-w-0"><p className="font-semibold">{m.full_name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{m.university} · Joined <LocalDate iso={m.joined_at} /></p></div>
          <Popover className="relative">
            <summary className={`${dangerButton} cursor-pointer list-none`}>Remove…</summary>
            <InPlaceForm action={removeClassroomMember} className="absolute right-0 z-10 mt-2 w-64 rounded-xl border-2 border-danger/40 bg-card p-3 shadow-xl">
              {hidden}<input type="hidden" name="studentId" value={m.student_id} />
              <p className="text-xs leading-5 text-muted-foreground">Remove {m.full_name} from {c.name}? They immediately lose access to what you shared with this classroom.</p>
              <SubmitButton className={`${confirmDangerButton} mt-3`}>Remove student</SubmitButton>
            </InPlaceForm>
          </Popover>
        </li>)}</ul>
        : <p className="mt-4 rounded-lg bg-background p-4 text-sm text-muted-foreground">No students enrolled yet.</p>}
    </section>

    <ShareList title="Lessons shared with this classroom" empty="Create a lesson draft in your workspace first." classroom={c} kind="lesson"
      items={lessons.map((l) => ({ id: l.id, title: l.title, meta: "", shared: l.shared, preview: `/teacher/lessons/${l.id}/preview` }))} />
    <ShareList title="Files shared with this classroom" empty="Upload a file in your workspace first." classroom={c} kind="material"
      items={materials.map((m) => ({ id: m.id, title: m.title, meta: `${m.file_name} · ${Math.max(1, Math.ceil(m.size_bytes / 1024))} KB`, shared: m.shared, preview: `/materials/${m.id}/preview` }))} />

    <section id="settings" className={card + " mt-4 scroll-mt-20"} data-classroom-settings>
      <h2 className="font-bold">Settings</h2>
      <InPlaceForm action={renameClassroom} className="mt-4 flex max-w-xl flex-wrap items-end gap-2">
        {hidden}
        <div className="min-w-40 flex-1"><label htmlFor="rename" className="mb-1 block text-xs font-semibold">Classroom name</label>
          <input key={c.name} id="rename" name="name" required minLength={2} maxLength={80} defaultValue={c.name} className={field} /></div>
        <SubmitButton className={button}>Rename</SubmitButton>
      </InPlaceForm>
      {!archived && <InPlaceForm action={rotateClassroomCode} className="mt-5 border-t border-card-border pt-4">
        {hidden}
        <div className="flex max-w-xl flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1"><label htmlFor="rotate-expiry" className="mb-1 block text-xs font-semibold">New join code expires after</label><ExpirySelect id="rotate-expiry" /></div>
          <SubmitButton className={button} data-rotate-code>Change code</SubmitButton>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Changing the code stops the old one, and links with it, at once. Enrolled students stay enrolled.</p>
      </InPlaceForm>}
      {archived ? <InPlaceForm action={setClassroomArchived} className="mt-5 border-t border-card-border pt-4">
        {hidden}<input type="hidden" name="archived" value="0" />
        <p className="mb-3 text-xs leading-5 text-muted-foreground">Restoring makes this classroom active again, so students can request to join and you can change sharing.</p>
        <SubmitButton className={button} data-toggle-archive>Restore classroom</SubmitButton>
      </InPlaceForm> : <details className="mt-5 border-t border-card-border pt-4" data-archive-classroom>
        <summary className={`${button} cursor-pointer list-none`}>Archive classroom…</summary>
        <InPlaceForm action={setClassroomArchived} className="mt-3 max-w-xl rounded-xl border-2 border-card-border bg-background/40 p-3">
          {hidden}<input type="hidden" name="archived" value="1" />
          <p className="mb-3 text-xs leading-5 text-muted-foreground">
            For the end of term: no one can join and sharing is frozen. Students keep read-only access to what you shared.
            {requests.length > 0 && <strong className="text-foreground"> {requests.length === 1 ? "The join request still waiting is" : `The ${requests.length} join requests still waiting are`} dropped.</strong>} You can restore the classroom later.
          </p>
          <SubmitButton className={button} data-toggle-archive>Archive classroom</SubmitButton>
        </InPlaceForm>
      </details>}
      <details className="mt-5 border-t border-card-border pt-4" data-delete-classroom>
        <summary className={`${dangerButton} cursor-pointer list-none`}>Delete classroom…</summary>
        <InPlaceForm action={deleteClassroom} className="mt-3 max-w-xl space-y-2 rounded-xl border-2 border-danger/40 bg-background/40 p-3">
          {hidden}
          <p className="text-xs leading-5 text-muted-foreground">
            This permanently deletes <span className="font-semibold text-foreground">{c.name}</span>: its join code, its {c.member_count} enrolled student{c.member_count === 1 ? "" : "s"} lose access to everything you shared here, and pending requests are dropped. Your lessons and files stay in your workspace. It cannot be undone.
          </p>
          <label className="block text-xs font-semibold">Type the classroom name to confirm
            <input name="confirmName" autoComplete="off" placeholder={c.name} className={field + " mt-1"} data-confirm-classroom-name />
          </label>
          <SubmitButton className={confirmDangerButton} data-confirm-delete-classroom>Delete classroom</SubmitButton>
        </InPlaceForm>
      </details>
    </section>
  </Shell></InPlaceNotices>;
}

function ShareList({ title, empty, items, classroom: c, kind }: {
  title: string; empty: string; classroom: ClassroomSummary; kind: "lesson" | "material";
  items: { id: string; title: string; meta: string; shared: boolean; preview: string }[];
}) {
  const archived = Boolean(c.archived_at);
  return <section className={card + " mt-4"} data-share-list={kind}>
    <h2 className="font-bold">{title}</h2>
    <p className="mt-2 text-sm text-muted-foreground">{archived
      ? "Sharing is frozen while the classroom is archived."
      : "Only students enrolled in this classroom can open what you share here. Other classrooms are not affected."}</p>
    {items.length ? <div className="mt-4 divide-y divide-card-border">{items.map((item) =>
      <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-share-item={item.id}>
        <div className="min-w-0"><h3 className="font-semibold">{item.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{item.meta ? item.meta + " · " : ""}{item.shared ? "Shared with this classroom" : "Not shared here"}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={item.preview} target="_blank" rel="noopener noreferrer" className={button}>Preview</a>
          {!archived && <ShareToggle kind={kind} itemId={item.id} classroomId={c.classroom_id} classroomName={c.name} shared={item.shared} className={button} />}
        </div>
      </article>)}</div>
      : <p className="mt-4 text-sm text-muted-foreground">{empty}</p>}
  </section>;
}
