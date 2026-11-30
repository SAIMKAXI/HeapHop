"use client";
// How a visitor contacts support: the address itself, plus three ways to use it. "Open in Gmail"
// works in any browser; "Email app" is the mailto: link, which only works if the computer has an
// email app set up (on many it just opens a blank browser window); "Copy" is for everyone else.
// Every way carries the same pre-written subject and text.
import { useState } from "react";
import { Check, Copy, ExternalLink, Mail } from "lucide-react";
import { SUPPORT_EMAIL, gmailComposeUrl } from "./links";

const pill = "inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 px-3.5 py-1 text-xs font-semibold transition-colors";

export function SupportEmail({ mailto, mark, label }: { mailto: string; mark: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
    } catch {
      // Older browsers or a blocked clipboard: select the address so Ctrl+C copies it.
      const el = document.querySelector(`[data-${mark}] [data-support-email]`);
      if (el) window.getSelection()?.selectAllChildren(el);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div {...{ [`data-${mark}`]: "" }} className="mt-3 rounded-xl border-2 border-card-border bg-background/40 p-3">
      {label && <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>}
      <p className="flex items-center gap-2 font-mono text-sm text-foreground">
        <Mail size={14} aria-hidden className="shrink-0 text-accent" />
        <span data-support-email className="select-all break-all">{SUPPORT_EMAIL}</span>
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <a href={gmailComposeUrl(mailto)} target="_blank" rel="noopener noreferrer" data-gmail
          className={`${pill} border-accent bg-accent text-background hover:opacity-90`}>
          Open in Gmail <ExternalLink size={12} aria-hidden />
        </a>
        <a href={mailto} data-mailto className={`${pill} border-card-border text-foreground hover:border-accent hover:text-accent`}>
          Email app
        </a>
        <button type="button" onClick={copy} data-copy-email aria-live="polite"
          className={`${pill} border-card-border text-foreground hover:border-accent hover:text-accent`}>
          {copied ? <><Check size={12} aria-hidden /> Copied</> : <><Copy size={12} aria-hidden /> Copy address</>}
        </button>
      </div>
    </div>
  );
}
