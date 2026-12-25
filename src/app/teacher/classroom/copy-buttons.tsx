"use client";
// Copies the join code, or a link that opens the student's Classroom page with the code filled in.
import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { joinPath } from "@/core/classrooms";
import { smallButton } from "@/ui/styles";

const button = `${smallButton} gap-1.5`;

export function CopyJoinCode({ code }: { code: string }) {
  const [result, setResult] = useState<{ what: "code" | "link"; ok: boolean } | null>(null);
  const copy = async (what: "code" | "link") => {
    const text = what === "code" ? code : window.location.origin + joinPath(code);
    const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
    setResult({ what, ok });
    window.setTimeout(() => setResult(null), 2500);
  };
  const done = (what: "code" | "link") => result?.ok && result.what === what;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} onClick={() => void copy("code")} data-copy-code>
        {done("code") ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {done("code") ? "Code copied" : "Copy code"}
      </button>
      <button type="button" className={button} onClick={() => void copy("link")} data-copy-link>
        {done("link") ? <Check size={14} aria-hidden /> : <Link2 size={14} aria-hidden />} {done("link") ? "Link copied" : "Copy join link"}
      </button>
      <span role="status" className="text-xs text-danger">{result && !result.ok && "Your browser blocked copying. Select the code and copy it yourself."}</span>
    </div>
  );
}
