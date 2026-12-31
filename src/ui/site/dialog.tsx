"use client";
// A box over the page that must be answered or closed first: a short form or a confirmation.
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { iconButton } from "@/ui/styles";

export function Dialog({ title, description, onClose, children, testId }: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  // Read before the dialog takes the focus, so closing it can give the focus back.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    // A field with autoFocus already has it.
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    return () => { if (opener instanceof HTMLElement) opener.focus(); };
  }, [opener]);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      data-dialog-backdrop
    >
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} data-dialog={testId}
        className="my-auto w-full max-w-md rounded-2xl border-2 border-card-border bg-card p-5 shadow-2xl outline-none sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={id} className="text-lg font-bold tracking-tight">{title}</h2>
            {description && <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className={iconButton}><X size={16} aria-hidden /></button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
