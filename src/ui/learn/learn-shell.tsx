"use client";

// The Learn section: the topic grid (/learn) or one topic's page (/learn/<slug>), or the lesson
// or example the address names (?lesson= / ?example=), which opens in place on either.
import { useEffect, useState } from "react";
import type { Trace } from "@/core/types";
import type { Lesson } from "@/core/learn";
import { EXAMPLES } from "@content/examples";
import { LESSONS } from "@content/lessons";
import type { RunFn } from "@/ui/editor/editor-shell";
import { PageFrame } from "@/ui/site/page-frame";
import { LazyVisualizer } from "@/ui/visualizer/lazy-visualizer";
import { backToList, hrefOf, usePick, type PickRef } from "./address";
import { shareCode } from "@/core/share-code";
import { LearnHome } from "./learn-home";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";
import { TopicPage } from "./topic-page";
import { topicBySlug } from "./topics";

async function programOf(pick: PickRef): Promise<{ code: string; input: string; lesson?: Lesson }> {
  const example = EXAMPLES.find((e) => shareCode("example", e.id) === pick.code);
  if (example) return { code: example.code, input: "" };
  const entry = LESSONS.find((l) => shareCode("lesson", l.id) === pick.code);
  if (!entry) throw new Error("This link doesn't lead to a lesson or example. Go back to Learn and choose one.");
  const lesson = await entry.load();
  return { code: lesson.code, input: lesson.input ?? "", lesson };
}

type Shown = { href: string } & ({ trace: Trace; lesson?: Lesson } | { error: string });

export function LearnShell({
  run, topic: slug, materials = [], topicMaterials = [], materialAudience,
}: {
  run: RunFn;
  topic?: string;
  materials?: TeacherMaterialRecord[];
  topicMaterials?: TeacherMaterialRecord[];
  materialAudience?: "teacher" | "student";
}) {
  const pick = usePick();
  const topic = slug ? topicBySlug(slug) : undefined;
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!pick) return;
    let current = true;
    const href = hrefOf(pick);
    (async () => {
      try {
        const program = await programOf(pick);
        const result = await run(program.code, { input: program.input });
        if (!current || (!result.ok && result.error.kind === "cancelled")) return;
        setShown(result.ok ? { href, trace: result.trace, lesson: program.lesson } : { href, error: result.error.message });
      } catch (e) {
        if (current) setShown({ href, error: e instanceof Error ? e.message : "This lesson could not be loaded." });
      }
    })();
    return () => { current = false; };
  }, [pick, run]);

  if (!pick) return <PageFrame current="learn">{topic ? <TopicPage topic={topic} teacherMaterials={topicMaterials} materialAudience={materialAudience} /> : <LearnHome materials={materials} materialAudience={materialAudience} />}</PageFrame>;
  if (shown?.href === hrefOf(pick) && "trace" in shown) {
    return <LazyVisualizer key={shown.href} trace={shown.trace} lesson={shown.lesson} current="learn" backLabel={topic?.title ?? "Learn"} onBack={backToList} />;
  }
  const failed = shown?.href === hrefOf(pick) && "error" in shown ? shown.error : null;
  return (
    <PageFrame current="learn">
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-5 py-24 text-center" role={failed ? "alert" : "status"}>
        {failed ? (
          <>
            <p data-run-error className="text-danger">{failed}</p>
            <button type="button" onClick={backToList} className="rounded-lg border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent hover:text-accent">Back to the lessons</button>
          </>
        ) : (
          <>
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-accent/30 border-t-accent" aria-hidden />
            <p className="text-sm text-muted-foreground">Running the program…</p>
          </>
        )}
      </div>
    </PageFrame>
  );
}
