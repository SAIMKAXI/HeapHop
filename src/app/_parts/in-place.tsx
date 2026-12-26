"use client";
// Forms whose result appears without leaving the page or moving it. The server action refreshes
// the page's data and returns a message, which <InPlaceNotices> shows at the bottom of the
// screen, so approving a student half-way down a long list keeps the list where it is.
import { createContext, startTransition, useCallback, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { X } from "lucide-react";
import type { ActionNotice } from "@/core/classrooms";
import { Banner } from "@/ui/auth/form-bits";

const Announce = createContext<(notice: ActionNotice) => void>(() => {});

/** Wraps a page whose forms are <InPlaceForm>s and shows their messages. */
export function InPlaceNotices({ children, okMs = 8000 }: { children: ReactNode; okMs?: number }) {
  const [shown, setShown] = useState<{ notice: ActionNotice; id: number } | null>(null);
  const announce = useCallback((notice: ActionNotice) => setShown((last) => ({ notice, id: (last?.id ?? 0) + 1 })), []);
  useEffect(() => {
    if (shown?.notice.kind !== "ok") return; // a problem stays until it is closed or replaced
    const timer = window.setTimeout(() => setShown(null), okMs);
    return () => window.clearTimeout(timer);
  }, [shown, okMs]);
  return (
    <Announce value={announce}>
      {children}
      {shown && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[var(--notice-bottom,1rem)] z-50 flex justify-[var(--notice-side,center)] px-4 sm:px-8" data-in-place-notice>
          <div key={shown.id} className="pointer-events-auto flex max-w-xl items-start gap-2 rounded-xl border border-card-border bg-card p-2 shadow-2xl [&>p]:mb-0">
            <Banner kind={shown.notice.kind}>{shown.notice.text}</Banner>
            <button type="button" aria-label="Close message" onClick={() => setShown(null)}
              className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"><X size={16} aria-hidden /></button>
          </div>
        </div>
      )}
    </Announce>
  );
}

export function InPlaceForm({ action, before, ...rest }: Omit<ComponentProps<"form">, "action"> & {
  action: (form: FormData) => Promise<ActionNotice>;
  /** Runs first; the form is not sent when it answers false. */
  before?: () => Promise<boolean>;
}) {
  const announce = useContext(Announce);
  return <form {...rest} action={async (form) => {
    try {
      if (before && !(await before())) return;
      const notice = await action(form);
      // In a transition, so the message and the refreshed page appear together.
      startTransition(() => announce(notice));
    } catch (error) {
      unstable_rethrow(error); // a redirect, for example to log in again
      announce({ kind: "error", text: "That could not be sent. Check your connection and try again." });
    }
  }} />;
}
