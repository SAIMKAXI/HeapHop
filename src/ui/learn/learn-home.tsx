// The Learn page: a hero with Byte pointing at the heading, the nine topics as a 3x3 grid of
// cards (each opens its topic page, /learn/<slug>), and a row for the Editor and the references.
import { ArrowRight, BookOpen, SquareTerminal } from "lucide-react";
import { EXAMPLES } from "@content/examples";
import { LESSONS } from "@content/lessons";
import { TopicArt, TopicIcon } from "./topic-art";
import { TOPICS, examplesOf, lessonsOf } from "./topics";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";

export const learnCard = "group relative flex flex-col overflow-hidden rounded-2xl border-2 border-card-border bg-card p-5 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-accent/70 hover:shadow-[0_0_28px_-8px_var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
export const iconTile = "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent";
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function LearnHome({
  materials = [], materialAudience,
}: {
  materials?: TeacherMaterialRecord[];
  materialAudience?: "teacher" | "student";
}) {
  const isTeacher = materialAudience === "teacher";
  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:py-12">
      <section data-learn-hero className="grid items-center gap-6 lg:grid-cols-[1fr_auto]">
        <div data-reveal-children>
          <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Learn C++ <span className="text-accent">visually.</span></h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Pick a topic, run real programs, and watch memory change one line at a time. Lessons stop at the moments that
            matter and ask you to predict what happens next.
          </p>
          <span className="mt-5 block h-1 w-16 rounded-full bg-accent" aria-hidden />
          <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground" data-learn-stats>
            <span><b className="text-foreground">{LESSONS.length}</b> lessons</span>
            <span><b className="text-foreground">{TOPICS.length}</b> topics</span>
            <span><b className="text-foreground">{EXAMPLES.length}</b> example programs</span>
          </p>
        </div>
        <div className="relative mx-auto hidden h-64 w-56 sm:block lg:h-72 lg:w-64" aria-hidden data-reveal>
          <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--accent)_22%,transparent),transparent_65%)]" />
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed, pre-sized image */}
          <img src="/media/byte-point.webp" alt="" width={463} height={790} data-byte-point className="relative h-full w-full object-contain drop-shadow-[0_18px_24px_rgba(0,0,0,0.35)]" />
        </div>
      </section>

      <h2 className="sr-only">Topics</h2>
      <ul data-reveal-children className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:max-lg:[&>li:last-child:nth-child(odd)]:col-span-2" data-topic-grid>
        {TOPICS.map((t) => {
          const lessons = lessonsOf(t).length;
          const programs = examplesOf(t).reduce((n, g) => n + g.examples.length, 0);
          return (
            <li key={t.slug} className="flex">
              <a href={`/learn/${t.slug}`} data-topic-card={t.topic} className={`${learnCard} flex-1`}>
                <div className="flex items-start justify-between gap-3">
                  <span className={iconTile}><TopicIcon topic={t.topic} /></span>
                  <TopicArt topic={t.topic} className="h-14 w-24 shrink-0 opacity-90 transition-opacity group-hover:opacity-100" />
                </div>
                <span className="mt-4 text-lg font-bold">{t.title}</span>
                <span className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">{t.short}</span>
                <span className="mt-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                  <span className="text-muted">{plural(lessons, "lesson")}{programs ? ` · ${plural(programs, "program")}` : ""}</span>
                  <span className="flex items-center gap-1 whitespace-nowrap font-semibold text-accent">
                    Explore topic <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>

      {(materials.length > 0 || isTeacher) && (
        <section className="mt-8 rounded-2xl border-2 border-card-border bg-card p-5 sm:p-6"
          data-classroom-materials={!isTeacher ? "true" : undefined}
          data-teaching-library={isTeacher ? "true" : undefined}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-wide text-accent">{isTeacher ? "YOUR TEACHING LIBRARY" : "YOUR CLASSROOM"}</p>
              <h2 className="mt-1 text-xl font-bold">{isTeacher ? "My teaching materials" : "Classroom materials"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {isTeacher
                  ? "Your uploaded files, including private materials and files you have shared with your classrooms."
                  : "Files your enrolled teachers have chosen to share with you."}
              </p>
            </div>
            {isTeacher
              ? <a href="/teacher/materials/new" className="text-sm font-semibold text-accent hover:underline">Upload material →</a>
              : <a href="/classroom" className="text-sm font-semibold text-accent hover:underline">Open classroom →</a>}
          </div>
          {materials.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-card-border px-4 py-6 text-center text-sm text-muted-foreground">
              {isTeacher ? "No materials uploaded yet. " : "No shared classroom materials yet."}
              {isTeacher && <a href="/teacher/materials/new" className="font-semibold text-accent hover:underline">Upload your first file.</a>}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-card-border">
              {materials.map((material) => {
                const topic = TOPICS.find((item) => item.topic === material.topic_slug);
                return (
                  <li key={material.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-learn-material={material.id}>
                    <div className="min-w-0">
                      <h3 className="font-semibold">{material.title}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">{material.file_name} · {Math.max(1, Math.ceil(material.size_bytes / 1024))} KB</p>
                      {material.description && <p className="mt-1 text-sm text-muted-foreground">{material.description}</p>}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {topic
                          ? <a href={"/learn/" + topic.slug} className="font-medium text-accent hover:underline">{topic.title}</a>
                          : "Private library only"}
                        {" · "}
                        {isTeacher ? (material.shared_at ? "Shared with a classroom" : "Private") : "Teacher-uploaded"}
                      </p>
                    </div>
                    <a href={"/materials/" + material.id + "/preview"} target="_blank" rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent"
                      data-open-material-preview>Open file</a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      <div data-reveal-children className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className={`${learnCard} sm:flex-row sm:items-center sm:gap-5 hover:translate-y-0`} data-learn-practice>
          <span className={iconTile}><SquareTerminal size={20} aria-hidden /></span>
          <div className="mt-3 flex-1 sm:mt-0">
            <h2 className="text-lg font-bold">Practice &amp; build</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Write your own C++ and step through it the same way.</p>
          </div>
          <a href="/editor" className="mt-4 inline-flex min-h-10 shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-full border-2 border-accent/60 px-4 py-1.5 text-sm lg:min-h-0 font-semibold text-accent transition-colors hover:bg-accent hover:text-background sm:mt-0 sm:self-center">
            Open the Editor <ArrowRight size={14} aria-hidden />
          </a>
        </section>
        <section className={`${learnCard} sm:flex-row sm:items-center sm:gap-5 hover:translate-y-0`} data-learn-references>
          <span className={iconTile}><BookOpen size={20} aria-hidden /></span>
          <div className="mt-3 flex-1 sm:mt-0">
            <h2 className="text-lg font-bold">Quick references</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Which C++ HeapHop runs, and answers to common questions.</p>
          </div>
          <span className="mt-4 flex shrink-0 gap-2 sm:mt-0">
            <a href="/supported" className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full border-2 border-card-border px-3.5 py-1.5 text-sm font-semibold lg:min-h-0 transition-colors hover:border-accent hover:text-accent">Supported C++</a>
            <a href="/faq" className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full border-2 border-card-border px-3.5 py-1.5 text-sm font-semibold lg:min-h-0 transition-colors hover:border-accent hover:text-accent">FAQ</a>
          </span>
        </section>
      </div>
    </div>
  );
}
