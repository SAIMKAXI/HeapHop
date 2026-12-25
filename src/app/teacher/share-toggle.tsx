"use client";
// Shares one lesson or file with one classroom, or stops sharing it. A lesson is run first: if
// students would hit a problem, the teacher sees it and decides.
import { useState } from "react";
import { InPlaceForm } from "@/app/_parts/in-place";
import { shareTeacherLesson, shareTeacherMaterial } from "@/server/actions/teacher-classroom";
import { SubmitButton } from "@/ui/site/submit-button";
import { smallButton } from "@/ui/styles";
import { lessonProblems } from "./check-lesson";

export function ShareToggle({ kind, itemId, classroomId, classroomName, shared, className = smallButton }: {
  kind: "lesson" | "material"; itemId: string; classroomId: string; classroomName: string; shared: boolean; className?: string;
}) {
  const [problems, setProblems] = useState<string[]>([]);
  const check = async () => {
    const found = await lessonProblems(itemId);
    setProblems(found);
    return found.length === 0;
  };
  const form = (label: string, pendingLabel: string, before?: () => Promise<boolean>) => (
    <InPlaceForm action={kind === "lesson" ? shareTeacherLesson : shareTeacherMaterial} before={before}>
      <input type="hidden" name="classroomId" value={classroomId} />
      <input type="hidden" name={kind === "lesson" ? "lessonId" : "materialId"} value={itemId} />
      <input type="hidden" name="shared" value={shared ? "0" : "1"} />
      <SubmitButton className={className} pendingLabel={pendingLabel} aria-label={`${label}: ${classroomName}`}
        {...(before || kind === "material" || shared ? { "data-toggle-sharing": "" } : { "data-share-anyway": "" })}>{label}</SubmitButton>
    </InPlaceForm>
  );
  if (problems.length === 0 || shared) {
    return kind === "lesson" && !shared ? form("Share here", "Checking…", check) : form(shared ? "Stop sharing" : "Share here", "Saving…");
  }
  return (
    <div role="alert" className="w-full max-w-md rounded-xl border-2 border-warning/40 bg-background p-3" data-share-problems>
      <p className="text-sm font-semibold text-warning">Students would have trouble with this lesson</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-xs leading-5">{problems.map((problem, i) => <li key={i}>{problem}</li>)}</ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a href={`/teacher/lessons/${itemId}/edit`} className={className}>Edit lesson</a>
        {form("Share anyway", "Sharing…")}
        <button type="button" className={className} onClick={() => setProblems([])}>Cancel</button>
      </div>
    </div>
  );
}
