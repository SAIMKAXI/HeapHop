"use client";

import { runProgramOnDemand } from "@/runtime/lazy";
import { EditorShell } from "@/ui/editor/editor-shell";

export default function EditorPage() {
  return <EditorShell run={runProgramOnDemand} />;
}
