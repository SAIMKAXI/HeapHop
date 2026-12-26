"use client";

// The code box: a transparent <textarea> over a coloured copy of the same text, with
// line numbers. Key rules come from text-edits.ts; the cursor is placed after React has
// written the new text, so fast typing never lands in the wrong place.
import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/ui/utils";
import { editForKey } from "./text-edits";
import { SyntaxView } from "./syntax-view";

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  /** What stands beside each line instead of its plain number, such as a button. */
  gutter?: (line: number) => ReactNode;
  /** A line to mark, scrolled into view when it changes. */
  markedLine?: number;
  /** Told which line the cursor is on. */
  onCaretLine?: (line: number) => void;
}

const TEXT = "py-6 pl-3 pr-6 font-mono text-[0.875rem] leading-relaxed";

export function CodeInput({ value, onChange, gutter, markedLine, onCaretLine }: CodeInputProps) {
  const helpId = useId();
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const colourRef = useRef<HTMLPreElement>(null);
  const caretRef = useRef<number | null>(null);
  /** Escape was pressed last, so Tab moves on to the next control instead of indenting. */
  const leavingRef = useRef(false);
  const lineCount = value.split("\n").length;

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (area && caretRef.current !== null) {
      area.setSelectionRange(caretRef.current, caretRef.current);
      caretRef.current = null;
    }
  }, [value]);

  useEffect(() => {
    const area = areaRef.current;
    const mark = markedLine && gutterRef.current?.children[markedLine - 1];
    if (!area || !(mark instanceof HTMLElement) || area === document.activeElement) return; // never move the text while someone types
    if (mark.offsetTop < area.scrollTop || mark.offsetTop + mark.offsetHeight > area.scrollTop + area.clientHeight)
      area.scrollTop = mark.offsetTop - area.clientHeight / 3;
  }, [markedLine]);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab" && leavingRef.current) return;
    if (e.key !== "Shift") leavingRef.current = e.key === "Escape";
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const area = e.currentTarget;
    const edit = editForKey({ value: area.value, start: area.selectionStart, end: area.selectionEnd }, e.key, e.shiftKey);
    if (!edit) return;
    e.preventDefault();
    if (edit.value === area.value) area.setSelectionRange(edit.caret, edit.caret);
    else { caretRef.current = edit.caret; onChange(edit.value); }
  }

  function syncScroll() {
    const area = areaRef.current;
    if (!area) return;
    if (gutterRef.current) gutterRef.current.scrollTop = area.scrollTop;
    if (colourRef.current) {
      colourRef.current.scrollTop = area.scrollTop;
      colourRef.current.scrollLeft = area.scrollLeft;
    }
  }

  return (
    <div className="flex h-full min-h-0">
      {/* With buttons in it, the gutter can be scrolled itself (by wheel, touch or focus) and takes the text along. */}
      <div ref={gutterRef} aria-hidden={!gutter} onScroll={gutter && ((e) => { if (areaRef.current) areaRef.current.scrollTop = e.currentTarget.scrollTop; })}
        className={cn("relative shrink-0 select-none border-r border-card-border/30 bg-code-bg pb-12 pt-6", gutter ? "overflow-y-auto [scrollbar-width:none]" : "w-13.5 overflow-hidden pr-2 text-right")}>
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i} className={cn("h-[1lh] font-mono text-[0.875rem] leading-relaxed text-muted", !gutter && "px-2")}>{gutter ? gutter(i + 1) : i + 1}</div>
        ))}
      </div>
      <div className="relative min-w-0 flex-1 bg-code-bg">
        <p id={helpId} hidden>Tab indents. To move on to the next control, press Escape, then Tab.</p>
        <pre ref={colourRef} aria-hidden className={`editor-highlight pointer-events-none absolute inset-0 overflow-hidden whitespace-pre ${TEXT}`}>
          {markedLine && <span className="absolute left-0 h-[1lh] w-[400rem] bg-accent/10" style={{ top: `calc(1.5rem + ${markedLine - 1}lh)` }} />}
          <code className="relative"><SyntaxView code={value} />{"\n"}</code>
        </pre>
        <textarea
          ref={areaRef}
          data-code-input
          aria-label="C++ code"
          aria-describedby={helpId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onScroll={syncScroll}
          onSelect={onCaretLine && ((e) => onCaretLine(e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split("\n").length))}
          spellCheck={false}
          wrap="off"
          placeholder="Write your C++ code here..."
          className={`relative z-10 h-full w-full resize-none bg-transparent text-transparent caret-foreground outline-none placeholder:text-muted ${TEXT}`}
        />
      </div>
    </div>
  );
}
