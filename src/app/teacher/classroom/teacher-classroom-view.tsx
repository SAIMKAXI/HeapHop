import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { InPlaceForm, InPlaceNotices } from "@/app/_parts/in-place";
import { Banner } from "@/ui/auth/form-bits";
import { LocalDate } from "@/ui/site/local-time";
import { SubmitButton } from "@/ui/site/submit-button";
import {
  createClassroom, deleteClassroom, renameClassroom, rotateClassroomCode, setClassroomArchived,
} from "@/server/actions/teacher-classroom";
import {
  EXPIRY_OPTIONS, isCodeExpired, MAX_CLASSROOM_STUDENTS, MAX_CLASSROOMS,
  type ClassroomMember, type ClassroomRequest, type ClassroomSummary,
} from "@/core/classrooms";
import type { LessonProgress } from "@/core/lesson-progress";
import { TeacherShell } from "@/ui/teacher/teacher-shell";
import { ShareToggle } from "../share-toggle";
import { formatBytes } from "@/core/teacher-materials";
import { CodeExpiry } from "./code-expiry";
import { CopyJoinCode } from "./copy-buttons";
import { ClassroomTabs } from "./classroom-tabs";
import { JoinRequests } from "./join-requests";
import { LessonStandings } from "./lesson-standings";
import { StudentList } from "./student-list";
import { card, confirmDangerButton, dangerButton, field, lift, pageTitle, panel, primaryButton, secondaryButton } from "@/ui/styles";

type Lesson = { id: string; title: string; shared: boolean };
type Material = { id: string; title: string; file_name: string; size_bytes: number; shared: boolean };

const button = secondaryButton;

function ExpirySelect({ id, defaultDays = 7 }: { id: string; defaultDays?: number | null }) {
  return <select id={id} name="expiryDays" defaultValue={defaultDays === null ? "never" : String(defaultDays)} className={field} data-expiry-select>
    {EXPIRY_OPTIONS.map((option) => <option key={option.label} value={option.days === null ? "never" : String(option.days)}>{option.label}</option>)}
  </select>;
}

// ---------------------------------------------------------------- list of classrooms

export function TeacherClassroomListView({ classrooms, notice, error }: { classrooms: ClassroomSummary[]; notice?: string; error?: string }) {
  const active = classrooms.filter((c) => !c.archived_at);
  const archived = classrooms.filter((c) => c.archived_at);
  const full = classrooms.length >= MAX_CLASSROOMS;
  return <TeacherShell current="classrooms" data-teacher-classroom>
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={pageTitle}>Classrooms</h1>
        {!full && <Link href="/teacher/classroom/new" className={primaryButton} data-new-classroom>New classroom</Link>}
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        One for each section, with its own join code, students and shared items: up to {MAX_CLASSROOMS} classrooms of {MAX_CLASSROOM_STUDENTS} students.
        Students who enter a code wait until you approve them.
      </p>
      {full && <ClassroomLimit />}
    </header>
    {notice && <Banner kind="ok">{notice}</Banner>}
    {error && <Banner kind="error">{error}</Banner>}

    <section className="grid gap-4 md:grid-cols-2" data-classroom-list>
      {active.map((c) => <ClassroomCard key={c.classroom_id} classroom={c} />)}
    </section>

    {archived.length > 0 && <section className="mt-6" data-archived-classrooms>
      <h2 className="font-bold">Archived classrooms</h2>
      <p className="mt-1 text-sm text-muted-foreground">Read-only. Students keep access to what you shared, but no one can join and nothing can be shared or unshared.</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">{archived.map((c) => <ClassroomCard key={c.classroom_id} classroom={c} />)}</div>
    </section>}
  </TeacherShell>;
}

function ClassroomLimit() {
  return <p className="mt-4 rounded-lg border border-card-border bg-card p-4 text-sm text-muted-foreground" data-classroom-limit>
    You have {MAX_CLASSROOMS} classrooms, the most allowed; archived ones count too. To create another, open one you no longer need and use Delete classroom in its Settings tab.
  </p>;
}

/** The page behind every "New classroom" button. */
export function NewClassroomView({ used, error }: { used: number; error?: string }) {
  return <TeacherShell current="classrooms">
    <div className="mx-auto max-w-2xl">
      <Link href="/teacher/classroom" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={14} aria-hidden /> Classrooms</Link>
      <h1 className={`${pageTitle} mb-6 mt-2`}>New classroom</h1>
      {error && <Banner kind="error">{error}</Banner>}
      {used >= MAX_CLASSROOMS ? <ClassroomLimit /> : <form action={createClassroom} className={`${card} space-y-4`} data-create-classroom>
        <div>
          <label htmlFor="classroom-name" className="mb-1.5 block text-sm font-semibold">Classroom name</label>
          <input id="classroom-name" name="name" required minLength={2} maxLength={80} placeholder="e.g. DSA Lab, Section B" className={field} />
        </div>
        <div>
          <label htmlFor="classroom-expiry" className="mb-1.5 block text-sm font-semibold">Join code expires after</label>
          <ExpirySelect id="classroom-expiry" />
        </div>
        <p className="text-sm text-muted-foreground">{used} of {MAX_CLASSROOMS} classrooms used. Archived classrooms count too.</p>
        <SubmitButton className={primaryButton} pendingLabel="Creating…">Create classroom</SubmitButton>
      </form>}
    </div>
  </TeacherShell>;
}

function ClassroomCard({ classroom: c }: { classroom: ClassroomSummary }) {
  return <a href={`/teacher/classroom/${c.classroom_id}`} className={`${card} ${lift} block`} data-classroom-card={c.classroom_id}>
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

// The code is always in sight; the rest is in tabs, with the everyday work first and the settings last.
export function TeacherClassroomDetailView({ classroom: c, members, requests, lessons, materials, progress, notice }: {
  classroom: ClassroomSummary; members: ClassroomMember[]; requests: ClassroomRequest[]; lessons: Lesson[]; materials: Material[]; progress: LessonProgress[] | null; notice?: string;
}) {
  const archived = Boolean(c.archived_at);
  const hidden = <input type="hidden" name="classroomId" value={c.classroom_id} />;
  const students = <>
    {!archived && <JoinRequests classroomId={c.classroom_id} requests={requests} />}
    <StudentList classroomId={c.classroom_id} classroomName={c.name} members={members}
      progress={progress} sharedLessons={lessons.filter((l) => l.shared).length} />
  </>;
  const shared = <>
    <ShareList title="Lessons" empty="Create a lesson first, then share it here." classroom={c} kind="lesson"
      items={lessons.map((l) => ({ id: l.id, title: l.title, meta: "", shared: l.shared, preview: `/teacher/lessons/${l.id}/preview`,
        below: l.shared && progress && <LessonStandings lessonId={l.id} members={members} progress={progress} /> }))} />
    <ShareList title="Files" empty="Upload a file first, then share it here." classroom={c} kind="material"
      items={materials.map((m) => ({ id: m.id, title: m.title, meta: `${m.file_name} · ${formatBytes(m.size_bytes)}`, shared: m.shared, preview: `/materials/${m.id}/preview` }))} />
  </>;
  const settings = (
  <section className={card} data-classroom-settings>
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
  );
  return <TeacherShell current="classrooms" classroomId={c.classroom_id} data-teacher-classroom><InPlaceNotices>
    <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className={`${pageTitle} break-words`} data-classroom-name>{c.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{archived && <span className="font-semibold text-foreground">Archived, read-only · </span>}{c.member_count} student{c.member_count === 1 ? "" : "s"} · Created <LocalDate iso={c.created_at} /></p>
      </div>
      {!archived && <section className={`${panel} w-full px-4 py-3 sm:w-auto`} aria-label="Join code" data-classroom-code-card>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div>
            <p className={`font-mono text-xl font-bold tracking-[0.15em] ${isCodeExpired(c.join_code_expires_at) ? "line-through opacity-60" : ""}`} data-classroom-code>{c.join_code}</p>
            <p className="text-xs text-muted-foreground" data-code-expiry><CodeExpiry expiresAt={c.join_code_expires_at} /></p>
          </div>
          <CopyJoinCode code={c.join_code} />
        </div>
      </section>}
    </header>
    {notice && <Banner kind="ok">{notice}</Banner>}
    <ClassroomTabs tabs={[
      { id: "students", label: "Students", count: archived ? 0 : requests.length, content: students },
      { id: "shared", label: "Lessons and files", content: shared },
      { id: "settings", label: "Settings", content: settings },
    ]} />
  </InPlaceNotices></TeacherShell>;
}

function ShareList({ title, empty, items, classroom: c, kind }: {
  title: string; empty: string; classroom: ClassroomSummary; kind: "lesson" | "material";
  items: { id: string; title: string; meta: string; shared: boolean; preview: string; below?: ReactNode }[];
}) {
  const archived = Boolean(c.archived_at);
  return <section className={`${card} [&+&]:mt-4`} data-share-list={kind}>
    <h2 className="font-bold">{title}</h2>
    <p className="mt-2 text-sm text-muted-foreground">{archived
      ? "Sharing is frozen while the classroom is archived."
      : "Only students enrolled in this classroom can open what you share here. Other classrooms are not affected."}</p>
    {items.length ? <div className="mt-4 divide-y divide-card-border">{items.map((item) =>
      <article key={item.id} className="py-3" data-share-item={item.id}><div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><h3 className="font-semibold">{item.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{item.meta ? item.meta + " · " : ""}{item.shared ? "Shared with this classroom" : "Not shared here"}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={item.preview} target="_blank" rel="noopener noreferrer" className={button}>Preview</a>
          {!archived && <ShareToggle kind={kind} itemId={item.id} classroomId={c.classroom_id} classroomName={c.name} shared={item.shared} className={button} />}
        </div></div>
        {item.below}
      </article>)}</div>
      : <p className="mt-4 text-sm text-muted-foreground">{empty}</p>}
  </section>;
}
