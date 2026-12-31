"use client";
import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { joinTeacherClassroom } from "@/server/actions/teacher-classroom";
import { SubmitButton } from "@/ui/site/submit-button";
import { field, primaryButton } from "@/ui/styles";

/** Closes the box the form floats in, if any, once the request has been answered. */
function CloseWhenSent() {
  const { pending } = useFormStatus();
  const sent = useRef(false);
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (sent.current && !pending) here.current?.closest("details")?.removeAttribute("open");
    sent.current = pending;
  }, [pending]);
  return <span ref={here} hidden />;
}

export function JoinForm({ joinCode }: { joinCode?: string }) {
  return <>
    {joinCode && <p className="mt-2 text-sm text-muted-foreground" data-join-link-hint>Your teacher&apos;s code is filled in. Press Request to join to ask for a place.</p>}
    <form action={joinTeacherClassroom} className="mt-4 flex flex-col gap-3 sm:flex-row" data-join-form>
      <label className="sr-only" htmlFor="classroom-join-code">Teacher join code</label>
      {/* A pasted code often brings spaces along: they are accepted here and removed on the server. */}
      <input id="classroom-join-code" className={`${field} font-mono uppercase tracking-widest`} name="joinCode" required maxLength={60} pattern="\s*([A-Fa-f0-9]\s*){10}" title="The 10 letters and numbers your teacher gave you" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="10-character join code" defaultValue={joinCode} />
      <SubmitButton className={`${primaryButton} shrink-0 whitespace-nowrap`} pendingLabel="Sending…">Request to join</SubmitButton>
      <CloseWhenSent />
    </form>
  </>;
}
